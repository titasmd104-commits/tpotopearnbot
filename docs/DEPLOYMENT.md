# VoltCoin Deployment & Operations Guide

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + TON Connect (`@tonconnect/ui-react`) + Recharts + Web Audio API.
- **Backend (`server.ts`)**: Express server with Vite middleware (dev) and static serving (prod), rate limiting (`express-rate-limit`), Telegram `initData` HMAC-SHA256 validation, server-side tap batch validation, Telegram Bot API `getChatMember` task verification, TON Center blockchain verification, and RFC 6238 TOTP 2FA setup/verification.
- **Live Cloud Persistence (AI Studio Preview)**: Firebase Auth (Google sign-in) + Firestore Enterprise with hardened `firestore.rules` (Eight Pillars, PII isolation, RBAC, terminal state locking, deterministic idempotency IDs).
- **Self-Hosted VPS Option**: Complete PostgreSQL Prisma schema (`prisma/schema.prisma`), standalone Telegram bot (`bot/telegram-bot.ts`), `Dockerfile`, `docker-compose.yml`, and `nginx.conf`.

## 2. Required Environment Variables
Configure in `.env` (or AI Studio Settings → Secrets). Never commit real secrets.

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public HTTPS URL used for TON Connect manifest and Telegram Mini App buttons |
| `TELEGRAM_BOT_TOKEN` | BotFather token used for `initData` HMAC verification, `getChatMember`, and bot notifications |
| `TELEGRAM_BOT_USERNAME` | Your bot username without `@` |
| `TELEGRAM_WEBAPP_URL` | HTTPS URL opened inside Telegram WebApp |
| `TONCENTER_API_KEY` | Optional higher-rate-limit API key from TON Center for `/api/ton/verify-tx` |
| `TONCENTER_API_URL` | Defaults to `https://toncenter.com/api/v2` |
| `SESSION_SIGNING_SECRET` | Random 32+ char secret for server receipts (auto-generates CSPRNG in memory if omitted) |
| `DATABASE_URL` | PostgreSQL connection string for self-hosted Prisma deployment |

## 3. Setting Up the Telegram Bot & Mini App
1. Message `@BotFather` on Telegram and create a bot (`/newbot`).
2. Copy the bot token into `TELEGRAM_BOT_TOKEN`.
3. Configure the menu button or `/newapp` pointing to your HTTPS `APP_URL`.
4. Start the bot worker on your VPS: `npx tsx bot/telegram-bot.ts`.

## 4. Docker VPS Deployment
```bash
cp .env.example .env
# Edit .env with your domain, Telegram Bot token, TON Center key, and DB password
docker compose up -d --build
```
Run Prisma migrations if using the PostgreSQL VPS backend:
```bash
npx prisma migrate dev --name init
```

## 5. Admin Access & Security Checklist
- The initial verified Super Admin email is configured in `firestore.rules` and `src/lib/firebase.ts`.
- Additional roles (`task_manager`, `finance_manager`, `super_admin`) are granted under **Admin Panel → Security & 2FA**.
- Enable and verify a TOTP authenticator app (Google Authenticator / Authy) under **Security & 2FA**.
- **Review `firestore.rules` before launching broadly**: audit balance caps, admin emails, and withdrawal thresholds for your production economy.

## 6. Testing & Verification
- Type-check: `npm run lint`
- Production build: `npm run build`
- Health check: `GET /api/health`
- TON manifest check: `GET /tonconnect-manifest.json`
- Verify Telegram `initData` rejection on invalid hash: `POST /api/telegram/verify`
- Verify duplicate tap batch rejection (`409 Conflict`): send same `batchId` twice to `POST /api/taps/validate`.
