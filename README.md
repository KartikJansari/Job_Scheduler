# mailflow — Full-Stack Email & Job Scheduler

A full-stack email campaign and job scheduling platform built with **React**, **TypeScript**, **Express**, **BullMQ**, **PostgreSQL (Prisma)**, **Redis**, **Google OAuth 2.0**, and the **Gmail API**.

- **Live Demo:** https://mailflow-scheduler-mu.vercel.app
- **Repository:** https://github.com/KartikJansari/Job_Scheduler

## Features

- **Durable delayed scheduling (no cron jobs):** Every recipient becomes a persistent `EmailDelivery` record in PostgreSQL and an idempotent delayed BullMQ job (`delivery-<id>`) in Redis, so scheduled campaigns survive restarts without duplicates.
- **Atomic per-sender hourly rate limiting:** Redis counters reserve hourly slots atomically across workers. When a sender hits its hourly limit, overflow deliveries are automatically marked `DEFERRED_BY_RATE_LIMIT` and rescheduled to the next UTC hour instead of dropped.
- **Cloud-ready Google OAuth 2.0:** First-party `HttpOnly` session cookies via Vercel rewrites (`/api/*`, `/auth/*`) and a single-use 60-second Redis handoff code (`/auth/exchange`). Each user gets an isolated workspace with encrypted OAuth tokens (`AES-256-GCM`).
- **Real email delivery over HTTPS:** Sends emails and attachments via the **Gmail API** (`https://gmail.googleapis.com/gmail/v1/users/me/messages/send`) with automatic token refresh — works cleanly on cloud platforms (like Railway Hobby/Trial) that block outbound SMTP ports. Also supports **SMTP** (`SMTP_*` or Ethereal sandbox) fallback for local development.
- **Interactive Compose studio:**
  - Split-screen editor with live email preview and delivery duration / rate-limit estimate.
  - Drag-and-drop or upload **CSV/TXT** recipient lists, or type/paste emails with deduplication and removable pills.
  - Quick starter templates, one-click schedule chips (**Send now**, **+5 min**, **+30 min**, **+1 hour**, **Tomorrow 9 AM**), and live counters.
  - Sender profile creation and management directly from Compose.
- **Gmail-style file attachments:** Attach any file type (up to **10 files**, **10 MB per file**, **15 MB total** per campaign) via picker or drag-and-drop, stored on disk with UUID keys and owner-checked downloads (`X-Content-Type-Options: nosniff`).
- **Full delivery lifecycle & preview:** Auto-refreshing **Scheduled** and **Sent** dashboards with debounced search, in-app email preview modal (showing status, headers, body, failure reasons, downloadable attachments, and Ethereal link when applicable), and safe **Cancel & Delete** for queued/deferred emails.
- **Optional integrations:** Elasticsearch delivery indexing (skipped cleanly when `ELASTICSEARCH_URL` is unset) and Slack rate-limit alerts via backend OAuth endpoints.

## Architecture

- **Frontend (`apps/web`):** React 18 + TypeScript + Vite SPA deployed on **Vercel**. `vercel.json` proxies `/api/*` and `/auth/*` to the backend so session cookies remain first-party. Includes `/privacy` for Google OAuth consent screen publishing.
- **Backend & Worker (`apps/api`):** Express + TypeScript + Prisma + BullMQ worker deployed on **Railway** alongside managed **PostgreSQL** and **Redis**.

## Project Structure

```text
├── apps/
│   ├── api/                 # Express API, BullMQ queue & worker, Prisma schema & migrations
│   │   ├── prisma/          # Database schema and migrations
│   │   └── src/             # server.ts, worker.ts, gmail.ts, auth.ts, queue.ts, rate-limit.ts, attachments.ts, search.ts, slack.ts
│   └── web/                 # React + Vite frontend & Vercel rewrite config
│       └── src/             # App.tsx, api.ts, styles.css, main.tsx
├── docker-compose.yml       # Local PostgreSQL, Redis, and Elasticsearch
└── package.json             # npm workspaces root
```

## Local Development

### 1. Configure environment variables
Copy `apps/api/.env.example` to `apps/api/.env` and fill in your values:

```env
PORT=4000
DATABASE_URL="postgresql://scheduler:scheduler@localhost:5432/email_scheduler?schema=public"
REDIS_URL=redis://localhost:6379
WEB_ORIGIN=http://localhost:5173
SESSION_SECRET=replace-with-a-long-random-secret

# Google OAuth 2.0 (also used for Gmail API sending when gmail.send scope is granted)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:4000/auth/google/callback

# Optional SMTP fallback (e.g. Gmail App Password or Ethereal sandbox)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=

# Optional Elasticsearch indexing (disabled when unset)
ELASTICSEARCH_URL=http://localhost:9200

# Throughput defaults
WORKER_CONCURRENCY=10
DEFAULT_EMAIL_DELAY_SECONDS=2
DEFAULT_MAX_EMAILS_PER_HOUR_PER_SENDER=200

# Optional Slack rate-limit notifications
SLACK_CLIENT_ID=
SLACK_CLIENT_SECRET=
SLACK_CALLBACK_URL=http://localhost:4000/api/integrations/slack/callback
```

### 2. Start infrastructure & install dependencies
```bash
docker compose up -d
npm install
```

### 3. Generate Prisma client & run migrations
```bash
npm run db:generate
npm run db:migrate
```

### 4. Run API, worker, and web app
```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:4000`

## Production Deployment

- **Frontend (Vercel):** Set `Root Directory` to `apps/web` (or deploy `apps/web` with `vercel.json`), with `VITE_API_URL` left empty so requests go through Vercel's `/api/*` and `/auth/*` proxy rewrites.
- **Backend (Railway):**
  - Build command: `npm install && npm run db:generate && npm run build --workspace @reachinbox/api`
  - Start command: `npm run start:prod --workspace @reachinbox/api`
  - Services: **PostgreSQL** (`DATABASE_URL`), **Redis** (`REDIS_URL`), plus `NODE_ENV=production`, `WEB_ORIGIN`, `SESSION_SECRET`, and Google OAuth variables.
- **Google Cloud Console:**
  - Enable the **Gmail API** for HTTPS sending.
  - Add authorized JavaScript origin `https://<your-vercel-domain>` and redirect URI `https://<your-api-domain>/auth/google/callback`.
  - Provide your homepage URL and `https://<your-vercel-domain>/privacy` on the OAuth Branding page to publish to external users.

> **Note:** On the live demo, Google displays its standard unverified-app prompt because the app requests the sensitive `gmail.send` scope prior to Google OAuth verification. Click **Go to ... (unsafe)** and allow access to sign in and send emails.
