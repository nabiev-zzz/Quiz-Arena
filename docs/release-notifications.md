# ZELQEN CORE release notifications

Every successful `main` push that passes the mobile and API CI jobs triggers one release notification.

The release notification is sent to:
- the `@zelqencore` Telegram channel;
- every active account's in-app notification inbox;
- registered devices whose content push preference is enabled.

Release commit SHA is used as an idempotency key so a workflow retry does not create duplicate in-app notifications or repeat the Telegram post when shared Redis/Valkey is available.

## Private user activity notifications

User-only events are sent privately, never to the public Telegram channel: profile edits, new followers, community post likes and comments, direct messages (without exposing message text in the push preview), ZC balance changes, completed learning tests and plan tasks, ranked Battle results, and successful subscription activations. Existing scheduled daily-task and Battle reminders remain enabled. These events are stored in the user's in-app notification inbox; device push respects the user's notification preferences.

## Required secret configuration

Create one strong random secret and set the exact same value in both locations:

1. Railway API service, production environment: `ZELQEN_RELEASE_WEBHOOK_SECRET`.
2. GitHub repository `nabiev-zzz/Quiz-Arena` → Settings → Secrets and variables → Actions → New repository secret: `ZELQEN_RELEASE_WEBHOOK_SECRET`.

Do not put the secret in source code, commit it, or send it in chat. The release endpoint rejects requests if the secret is missing or invalid. The existing Telegram bot token remains separate and stays only in Railway as `TELEGRAM_CHANNEL_BOT_TOKEN`.

Optional GitHub Actions repository variable: `ZELQEN_API_URL`. If omitted, the production API URL is used.
