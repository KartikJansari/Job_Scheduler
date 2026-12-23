# ReachInbox Email Scheduler

Production-oriented email scheduling demo built with Express, BullMQ, PostgreSQL, Redis, Elasticsearch, Ethereal SMTP, and React.

## Status

Initial project scaffold: persistent database schema, delayed-job queue, worker and dashboard foundations are included. Add OAuth credentials to enable Google and Slack flows.

## Architecture

- PostgreSQL is the source of truth for users, campaigns, deliveries, and audit events.
- Each recipient becomes a durable `EmailDelivery` record and one BullMQ delayed job.
- Jobs use deterministic IDs (`delivery:<uuid>`) to prevent duplicate enqueueing.
- Redis counters reserve per-sender hourly slots atomically across every worker instance.
- When a sender is capped, the delivery is deferred to the next hour instead of discarded.
- Elasticsearch indexes delivery status changes for search.

## Local start

1. Copy `apps/api/.env.example` to `apps/api/.env` and fill in secrets.
2. Start infrastructure: `docker compose up -d`.
3. Install dependencies: `npm install`.
4. Generate and migrate the database: `npm run db:generate && npm run db:migrate`.
5. Start API, worker, and dashboard: `npm run dev`.

## Required configuration

Use real Google and Slack developer applications with the callback URLs shown in `.env.example`. Ethereal credentials can be created at https://ethereal.email/.

## Throughput controls

`WORKER_CONCURRENCY`, `DEFAULT_EMAIL_DELAY_SECONDS`, and `DEFAULT_MAX_EMAILS_PER_HOUR_PER_SENDER` are configuration values. The worker creates an atomic Redis per-sender/hour reservation before SMTP send. Overflow work is rescheduled for the next hour, preserving delivery identity and sequence as closely as possible.

No cron jobs are used. BullMQ delayed jobs stay in Redis across application restarts, while PostgreSQL keeps lifecycle state and enables safe reconciliation.
