require('dotenv').config();

const express = require('express');
const path = require('path');
const TelegramBot = require('node-telegram-bot-api');

const BOT_TOKEN = process.env.BOT_TOKEN;
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const API_URL = 'https://rest-apins.vercel.app/api/search/soundcloud';
const MAX_RESULTS = 5;

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN is missing. Copy .env.example to .env and add your BotFather token.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (_req, res) => res.json({ ok: true }));

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Web page listening on port ${PORT}`);
});

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

function escapeHtml(value, fallback = 'Unknown') {
  const text = value == null || String(value).trim() === '' ? fallback : String(value);
  return text.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function safeSoundCloudUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || !['soundcloud.com', 'www.soundcloud.com'].includes(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function searchSoundCloud(query, limit = MAX_RESULTS) {
  const url = new URL(API_URL);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(limit));

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Search API returned HTTP ${response.status}`);

  const payload = await response.json();
  if (!payload || payload.success !== true || !Array.isArray(payload.result)) {
    throw new Error('Search API returned an unexpected response');
  }

  return payload.result
    .filter((item) => item && safeSoundCloudUrl(item.url))
    .slice(0, limit)
    .map((item) => ({
      title: item.title || 'Untitled track',
      user: item.user || 'Unknown artist',
      duration: item.duration || 'Unknown',
      plays: item.plays || 'Unknown',
      url: safeSoundCloudUrl(item.url),
    }));
}

function commandQuery(message) {
  const text = message.text || message.caption || '';
  return text.replace(/^\/\w+(?:@\w+)?\s*/i, '').trim();
}

function trackText(track, index) {
  const prefix = index == null ? '' : `<b>${index}.</b> `;
  return `${prefix}<b>${escapeHtml(track.title)}</b>\n` +
    `Artist: ${escapeHtml(track.user)} · Length: ${escapeHtml(track.duration)} · Plays: ${escapeHtml(track.plays)}`;
}

function sendText(chatId, text, options = {}) {
  return bot.sendMessage(chatId, text, options).catch((error) => {
    console.error(`Could not send Telegram message to ${chatId}:`, error.message);
  });
}

bot.onText(/^\/start(?:@\w+)?(?:\s+[^\n]*)?$/i, (message) => {
  sendText(message.chat.id,
    'Hi! I can search SoundCloud tracks and share links.\n\n' +
    'Try /play umaasa or /search artist name. I can’t join a Telegram voice/video call using a bot token.');
});

bot.onText(/^\/help(?:@\w+)?(?:\s+[^\n]*)?$/i, (message) => {
  sendText(message.chat.id,
    '<b>SoundCloud bot commands</b>\n' +
    '/play &lt;query&gt; — find the best match and open it on SoundCloud\n' +
    '/search &lt;query&gt; — show up to five matches\n' +
    '/ping — check whether I’m responding\n' +
    '/id — show this chat’s ID\n' +
    '/help — show this message\n\n' +
    'Note: /play shares a track link; a bot-token account cannot stream into a group call.',
    { parse_mode: 'HTML' });
});

bot.onText(/^\/ping(?:@\w+)?(?:\s+[^\n]*)?$/i, (message) => {
  sendText(message.chat.id, 'Pong. SoundCloud search bot is online.');
});

bot.onText(/^\/id(?:@\w+)?(?:\s+[^\n]*)?$/i, (message) => {
  sendText(message.chat.id,
    `Chat ID: <code>${message.chat.id}</code>\nType: ${escapeHtml(message.chat.type)}`,
    { parse_mode: 'HTML' });
});

async function handleSearch(message, playFirst) {
  const query = commandQuery(message);
  if (!query) {
    return sendText(message.chat.id, `Usage: ${playFirst ? '/play' : '/search'} &lt;song or artist name&gt;`, {
      parse_mode: 'HTML',
    });
  }
  if (query.length > 160) {
    return sendText(message.chat.id, 'Please keep the search under 160 characters.');
  }

  try {
    const tracks = await searchSoundCloud(query);
    if (tracks.length === 0) {
      return sendText(message.chat.id, `No SoundCloud matches found for: ${escapeHtml(query)}`, {
        parse_mode: 'HTML',
      });
    }

    if (playFirst) {
      const track = tracks[0];
      return sendText(message.chat.id,
        `<b>Best match</b>\n${trackText(track)}\n\n` +
        'I can’t play audio inside a Telegram group voice/video call with a bot token. Use the button to open the track.',
        {
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [[{ text: 'Open in SoundCloud', url: track.url }]],
          },
        });
    }

    const keyboard = tracks.map((track, index) => [{
      text: `Open #${index + 1}: ${String(track.title).slice(0, 45)}`,
      url: track.url,
    }]);
    return sendText(message.chat.id,
      `<b>SoundCloud results for:</b> ${escapeHtml(query)}\n\n` +
      tracks.map((track, index) => trackText(track, index + 1)).join('\n\n'),
      {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: keyboard },
      });
  } catch (error) {
    console.error('SoundCloud search failed:', error.message);
    const text = error.name === 'TimeoutError' || error.name === 'AbortError'
      ? 'SoundCloud search timed out. Please try again in a moment.'
      : 'The SoundCloud search service is temporarily unavailable. Please try again later.';
    return sendText(message.chat.id, text);
  }
}

bot.onText(/^\/search(?:@\w+)?(?:\s+[\s\S]*)?$/i, (message) => handleSearch(message, false));
bot.onText(/^\/play(?:@\w+)?(?:\s+[\s\S]*)?$/i, (message) => handleSearch(message, true));

bot.on('polling_error', (error) => {
  console.error('Telegram polling error:', error.message);
});

bot.setMyCommands([
  { command: 'play', description: 'Find a SoundCloud track' },
  { command: 'search', description: 'Show up to five SoundCloud matches' },
  { command: 'ping', description: 'Check that the bot is online' },
  { command: 'id', description: 'Show this chat ID' },
  { command: 'help', description: 'Show command help' },
]).catch((error) => console.error('Could not register bot commands:', error.message));

async function shutdown(signal) {
  console.log(`${signal} received; shutting down`);
  try {
    await bot.stopPolling();
  } catch (error) {
    console.error('Error stopping Telegram polling:', error.message);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
