# 🚀 ReachInbox Full-Stack Email Job Scheduler

A production-grade, distributed email scheduling service and real-time dashboard built to handle high-throughput email campaigns with reliable delayed delivery, provider throttling, hourly rate limiting, Slack notifications, and search indexing.

---

## 🎯 Architecture Overview

```
                                      +------------------------------------+
                                      |     Next.js 14 Web Dashboard       |
                                      |  (Figma-Faithful, Google/PW Auth)  |
                                      +-----------------+------------------+
                                                        |
                                            REST APIs / JWT Session
                                                        |
                                                        v
                                      +-----------------+------------------+
                                      |       Express.js TypeScript API    |
                                      |  (Controllers, Bull Board, Auth)   |
                                      +---+-------------+--------------+---+
                                          |             |              |
                    Prisma ORM            |             | Redis 7      | Elasticsearch 8
                        v                 |             v              v
      +-----------------+---+             |   +---------+--------+  +--+---------------+
      | PostgreSQL Database |             |   | BullMQ Queue     |  | Elasticsearch    |
      | - Users             |             |   | - Delayed ZSet   |  | - recipient      |
      | - Senders           |             |   | - No Cron Jobs   |  | - subject / body |
      | - Campaigns         |             |   +---------+--------+  | - status index   |
      | - Scheduled Emails  |             |             |           +------------------+
      | - Slack Connections |             |             | Job Poll
      +---------------------+             |             v
                                          |   +---------+--------+
                                          |   | BullMQ Worker    |
                                          |   | (Concurrency: 10)|
                                          |   +----+--------+----+
                                          |        |        |
                                          |        |        +-------------------------+
                                          |        v                                  v
                                          |   +----+--------------------+   +---------+--------+
                                          |   | Hourly Rate Limiter     |   | Min-Delay (2s)   |
                                          |   | - Redis Counter / Hour  |   | Throttling       |
                                          |   | - Next-Window Reschedule|   +---------+--------+
                                          |   +----+--------------------+             |
                                          |        | (Rate Limit Exceeded)            v
                                          |        v                        +---------+--------+
                                          |   +----+--------------------+   | Ethereal Mail    |
                                          |   | Slack Notification API  |   | Fake SMTP Server |
                                          |   | (Live Webhook / OAuth)  |   +------------------+
                                          |   +-------------------------+
```

---

## 🌟 Key Features & Requirements Matrix

### 1. Backend Core & Queue Engine
* **Zero Cron Jobs**: All scheduling is executed strictly through **BullMQ delayed jobs** backed by Redis Sorted Sets (`zset`). No OS `crontab`, no `node-cron`, and no `agenda`.
* **Disaster Recovery & Restart Resilience**:
  * Redis persistence maintains all pending delayed timers even if the process or machine restarts.
  * PostgreSQL maintains relational state across `SCHEDULED`, `PROCESSING`, `SENT`, `RESCHEDULED`, and `FAILED`.
  * On server restart, BullMQ reconnects to Redis and resumes exact job countdowns without duplication or restarting from scratch.
* **Strict Idempotency**: Every email has an atomic idempotency key (`email_${id}`). The worker executes an atomic transition from `SCHEDULED` to `PROCESSING` to prevent duplicate sends across concurrent workers.
* **Worker Concurrency**: Configurable via `WORKER_CONCURRENCY=10`. Multiple workers safely process jobs in parallel.
* **Provider Throttling (Delay Between Sends)**: Configurable minimum delay (e.g. `2000ms`) between successive email transmissions per sender to mimic provider limits.
* **Hourly Rate Limiting**:
  * Redis-backed atomic counters keyed by `ratelimit:{senderId}:{YYYYMMDDHH}`.
  * Configurable per sender / tenant (default: 200 emails/hour).
  * **Never drops jobs**: If the hourly threshold is reached, the job is delayed to the next hour window ($T_{\text{next\_hour}} - \text{now()}$) preserving queue order.
* **Live Slack Alerting**:
  * Seamless Slack OAuth connection flow.
  * The instant a sender's hourly limit is breached, the backend fires a live, styled Slack message directly to the user's connected workspace channel.
  * Graceful fallback if Slack is not connected (no errors, notifications start working immediately upon connection).
* **Elasticsearch 8 Indexing**:
  * Every scheduled and sent email is indexed into Elasticsearch (`recipient`, `sender`, `subject`, `body`, `status`, `scheduledAt`, `sentAt`).
  * Instant sub-millisecond full-text search accessible from the top search bar.
* **Live Bull Board Dashboard**:
  * Real-time queue observability mounted at `http://localhost:5000/admin/queues`.
  * Visualizes active, waiting, delayed, and completed jobs.
* **Fake SMTP via Ethereal Email**:
  * Real SMTP transport using Nodemailer.
  * Generates live test message preview URLs for every email.

### 2. Frontend (Faithful to Figma)
* **Google OAuth & Personal Email Login**:
  * Real Google Sign-In with profile photo, name, and email.
  * Fallback email and password registration with JWT authentication.
* **Sidebar ("ONB" Branding)**:
  * Stylized "ONB" logo matching the Figma design.
  * Logged-in user profile pill with avatar, name (*Oliver Brown*), email, and dropdown menu.
  * Pill "+ Compose" button with green border.
  * Section label **"CORE"** with active pill counters for **Scheduled** and **Sent** tabs.
* **Compose Modal & CSV Lead Parser**:
  * "From" sender dropdown selector.
  * "To" input with **CSV/Text lead file uploader** (`✓ X email addresses detected`).
  * Inline controls for **Delay between 2 emails** and **Hourly Limit**.
  * Rich Text Editor with complete formatting toolbar.
  * **"Send Later" Popover**: Calendar date & time picker with quick presets (*Tomorrow*, *10:00 AM*, *11:00 AM*, *3:00 PM*).
* **Scheduled & Sent Tables**:
  * Orange/amber pill badge for scheduled timestamps (`🕒 Tue 9:15:12 AM`).
  * Gray pill badge for sent emails (`Sent`) with link to view the email on Ethereal Mail.
* **Email Detail View**:
  * Thread header with sender avatar, timestamp, formatted HTML body, and attachment cards.

---

## 🛠️ Tech Stack

* **Backend**: Node.js, TypeScript, Express.js, Prisma ORM, PostgreSQL, BullMQ, ioredis, Nodemailer, Elasticsearch, `@slack/web-api`, `@bull-board/express`.
* **Frontend**: Next.js 14 (App Router), React 18, Tailwind CSS, TanStack React Query, Lucide Icons.
* **Testing**: Vitest, Supertest.

---

## 🚀 Getting Started

### Prerequisites
* **Node.js** v18+ (tested on Node v24)
* **Docker** (optional for containerized PostgreSQL, Redis, and Elasticsearch)
* **Local Redis** (a standalone Redis binary is already bundled in `bin/redis/` for zero-docker Windows execution)

### 1. Installation
```bash
# Clone the repository
git clone <your-repo-url>
cd JobScheduler

# Install dependencies for all workspaces
npm install
```

### 2. Environment Variables
Copy `.env.example` to `apps/api/.env` and configure credentials if desired:
```bash
cp .env.example apps/api/.env
```

Key environment variables:
| Variable | Description | Default |
| :--- | :--- | :--- |
| `PORT` | API server port | `5000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgrespassword@localhost:5432/reachinbox_scheduler` |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `ELASTICSEARCH_URL` | Elasticsearch node | `http://localhost:9200` |
| `WORKER_CONCURRENCY` | Parallel email worker threads | `10` |
| `MIN_EMAIL_DELAY_MS` | Minimum spacing between emails per sender | `2000` |
| `MAX_EMAILS_PER_HOUR_PER_SENDER` | Hourly sender rate limit | `200` |

### 3. Running via Docker (Recommended for Production)
```bash
docker compose up -d
```
This spins up PostgreSQL 16, Redis 7 (with AOF persistence), Elasticsearch 8, the Express API, and the Next.js frontend.

### 4. Running Locally
Run Redis, the API server, and the Next.js frontend concurrently:
```bash
npm run dev
```

* **Frontend Dashboard**: [http://localhost:3000](http://localhost:3000)
* **API Server**: [http://localhost:5000](http://localhost:5000)
* **Bull Board Queue Dashboard**: [http://localhost:5000/admin/queues](http://localhost:5000/admin/queues)

---

## 🧪 Running Automated Tests

Run the full automated test suite (18 unit and integration tests):
```bash
npm run test
```

Test coverage includes:
1. `rate-limit.test.ts`: Hourly limit enforcement, next-hour delay calculations, and zero job drops.
2. `slack.test.ts`: Live Slack notification dispatch, token handling, and graceful disconnect fallbacks.
3. `idempotency.test.ts`: Deduplication keys and atomic processing claims.
4. `api.test.ts`: Scheduling APIs, CSV lead uploads, search, and authentication.

---

## 📹 Demo Video Walkthrough Guide (5-Minute Scenario)

1. **Authentication**:
   * Open `http://localhost:3000/login`.
   * Log in with Google or create a user account.
   * Observe user name and avatar loaded in the left sidebar.
2. **Scheduling Single & Batch CSV Emails**:
   * Click **Compose**.
   * Select a sender, enter subject and body.
   * Upload a `.csv` lead list; note the parsed count badge.
   * Click the clock icon, pick a date & time or choose "Tomorrow, 10:00 AM", and click **Send Later**.
   * View the email listed under **Scheduled** with its orange time badge.
3. **Queue Visibility via Bull Board**:
   * Open `http://localhost:5000/admin/queues` in another tab to observe delayed jobs counting down.
4. **Server Crash / Restart Survival**:
   * Schedule an email for 1 minute in the future.
   * Stop the backend server completely (`Ctrl + C`).
   * Restart the server (`npm run dev:api`).
   * Observe the job seamlessly dispatching at the exact scheduled time without duplicate sends.
5. **Rate Limiting & Live Slack Alert**:
   * Connect Slack via the sidebar button.
   * Schedule a batch exceeding the sender's hourly limit.
   * Watch the first $N$ emails send immediately, the remainder reschedule to the next hour window, and a styled alert arrive in your Slack channel.
6. **Viewing Delivered HTML in Ethereal**:
   * Navigate to the **Sent** tab.
   * Click an email to open its detail view, then click **"Open in Ethereal Mail"** to view the live rendered email.

---

## 📦 GitHub Submission & Collaborator Setup

1. **Create a Private GitHub Repository**:
   ```bash
   # Add your remote origin
   git remote add origin https://github.com/<your-username>/reachinbox-scheduler.git

   # Push master branch
   git branch -M master
   git push -u origin master
   ```

2. **Grant Collaborator Access**:
   Go to your repository **Settings** → **Collaborators** → **Add people**:
   * Add: **`Mitrajit`**
   * Add: **`Yadav036`**

---

## ⚖️ Architectural Assumptions, Trade-Offs & Shortcuts

1. **BullMQ Redis Sorted Sets vs Database Polling**:
   * *Choice*: BullMQ uses Redis Sorted Sets (`zset`) with microsecond resolution for delayed countdowns.
   * *Trade-off*: Avoids periodic SQL `SELECT ... WHERE scheduledAt <= NOW()` queries that cause high database CPU load and locking under 1,000+ email batches.
2. **Fixed vs Sliding Hourly Rate-Limiting Windows**:
   * *Choice*: Keyed by `senderId:YYYY-MM-DD-HH` using atomic Redis Lua increment and 2-hour TTL.
   * *Trade-off*: Fixed calendar windows provide deterministic boundary alignment, making next-window rescheduling offset calculations exact and predictable for users.
3. **Ethereal Email vs Production SMTP Providers (SES/SendGrid)**:
   * *Choice*: Ethereal Fake SMTP.
   * *Trade-off*: Allows realistic end-to-end SMTP handshakes and generates authentic browser preview URLs without burning real domain IP reputation or incurring external API costs during evaluation.
4. **Elasticsearch Multi-Tenant Filtering**:
   * *Choice*: All email documents include `userId` and use `bool.filter: [{ term: { userId } }]`.
   * *Trade-off*: Ensures absolute tenant isolation so users can never search or view emails belonging to other tenants.
5. **Zero Cron Policy**:
   * *Choice*: Exclusively BullMQ delayed jobs with Redis AOF persistence.
   * *Benefit*: Ensures 100% crash survival and guarantees no emails are resent or restarted from Day 1.

