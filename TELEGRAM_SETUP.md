# Telegram Mini App setup

The game reads Telegram Mini App initialization data from `Telegram.WebApp.initData` and sends it to `POST /api/telegram-auth`. The Vercel function validates Telegram's HMAC-SHA-256 signature and rejects data older than 24 hours. The bot token is server-only and is never sent to the browser.

## Required one-time setup

1. Create or choose the game's bot in [@BotFather](https://t.me/BotFather).
2. In Vercel, open the `arena-of-glory` project → Settings → Environment Variables. Add `BOT_TOKEN` with the bot token from BotFather for Preview and Production. Do not put it in source code or a `VITE_*` variable.
3. In BotFather, configure the bot's Main Mini App (or menu button) to open the deployed HTTPS URL. Set the app domain for the same Vercel domain when prompted.
4. Redeploy after adding the environment variable, then open the app from the bot inside Telegram.

Until `BOT_TOKEN` is configured, the app intentionally displays that Telegram verification needs setup. Outside Telegram, it remains usable as a local guest profile.

This first integration verifies the Telegram identity and displays the trusted Telegram profile. Persistent cloud saves, cross-device sync, Stars purchases, and leaderboard authority are separate backend work and are not claimed as implemented.
