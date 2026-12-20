# Gitracker

**Live:** [gtrk.vercel.app](https://gtrk.vercel.app)

A lightweight, zero-login GitHub release tracker with always-on background Web Push notifications.

Built with the same minimalist, fast, no-bloat aesthetic as [alfarizium.vercel.app](https://alfarizium.vercel.app/).

## How It Works
- **No login required**: Each browser generates a random `deviceId` stored in `localStorage` and mirrored to a Private **Vercel Blob** document (`devices/{deviceId}.json`) so your list persists and reloads instantly.
- **Cross-device sync**: Click **Sync link** to copy a private URL (`/?sync=<deviceId>`) and open the same repo list on another browser or phone.
- **Rate-limit-safe release checks**: Reads GitHub's public `releases.atom` feed (falling back to `tags.atom`) without needing a GitHub token.
- **Always-on background alerts**: A private Vercel Schedule (`api/check-releases`, every 15 minutes) checks all tracked repositories and dispatches both standard Web Push notifications and Telegram messages.

## Telegram Notifications
- **Bring your own bot (works immediately)**: In the sidebar under **Telegram**, click **Connect Telegram**, paste a bot token from `@BotFather` (make sure to send your bot `/start` once) and your Chat ID (e.g. from `@userinfobot`), then hit **Save**. Your token is stored only in Private Vercel Blob and never sent back to the browser.
- **Optional shared-bot mode**: Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, and optionally `TELEGRAM_WEBHOOK_SECRET` on Vercel, then point your bot's webhook to `/api/telegram/webhook` for one-tap deep-link pairing (`https://t.me/<bot>?start=<deviceId>`).

## Environment Variables
- `BLOB_READ_WRITE_TOKEN` / `BLOB_STORE_ID` — provisioned automatically by connecting a **Private Vercel Blob** store.
- `VAPID_PUBLIC_KEY` — Web Push VAPID public key.
- `VAPID_PRIVATE_KEY` — Web Push VAPID private key (encrypted/secret).
- `VAPID_SUBJECT` — contact URI (e.g. `mailto:you@example.com`).
- `TELEGRAM_BOT_TOKEN` *(optional)* — shared Telegram bot token.
- `TELEGRAM_BOT_USERNAME` *(optional)* — shared Telegram bot username (without `@`).
- `TELEGRAM_WEBHOOK_SECRET` *(optional)* — secret token verifying `/api/telegram/webhook` requests.

## Notes
- On **iOS / iPadOS**, Web Push requires adding Gitracker to the Home Screen first (Safari → Share → Add to Home Screen).
