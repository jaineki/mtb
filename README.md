# Telegram SoundCloud Search Bot

Node.js Telegram bot that searches the supplied SoundCloud API and shares track links in groups and channels. Express serves the static landing page in `public/index.html` and a `/healthz` endpoint.

## Important: call playback

`/play <query>` searches for the best match and includes an **Open in SoundCloud** button. It does not stream audio into a Telegram group voice/video call. Telegram's Bot API can send audio messages, but it does not let a bot-token account join and play into a group call. Actual call playback needs a separate MTProto client/account and a calling library such as PyTgCalls; the bot token alone is not enough.

## Commands

- `/play <song or artist>` — show the best SoundCloud result with a link.
- `/search <song or artist>` — show up to five results with buttons.
- `/ping` — check that the bot is responding.
- `/id` — show the chat ID.
- `/help` — show command help.

Example: `/play umaasa`. Group members can also target the bot, for example `/play@YourBotName umaasa`.

## Setup

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token. Never commit or share the token.
2. Install Node.js 18 or later.
3. Copy `.env.example` to `.env` and add your token as `BOT_TOKEN`.
4. Install packages and run the bot and web page server:

   ```bash
   npm install
   npm start
   ```

The landing page is served at `http://localhost:3000/` by default. Set `PORT` to change the web server port. `/healthz` returns a small JSON health response. Keep the process running on an always-on host if the bot needs to respond continuously; a sleeping development sandbox is not an always-on host.

## Add it to Telegram

Add the bot to your group. Commands should be delivered with normal group privacy settings. To let it read ordinary non-command group messages, disable privacy mode in BotFather or make it an administrator; this is not needed for `/play` or `/search`. In a channel, grant it permission to post if you want it to reply there.

## Search endpoint

The bot calls `https://rest-apins.vercel.app/api/search/soundcloud` with `q` and `limit=5`. It expects a successful JSON response containing a `result` array, and only returns links that use HTTPS on `soundcloud.com`. The search endpoint is an external service, so its availability and response format are outside this project's control.
