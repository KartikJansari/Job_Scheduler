# 🎙️ 5-Minute ReachInbox Demo Video Script & Recording Guide

This document provides a timed, step-by-step speaking script and screen-recording checklist to record your **5-minute demo video** for the ReachInbox submission.

---

## ⏱️ Timeline & Screen Flow Overview

```
[0:00 - 0:45] Intro & Architecture (BullMQ + Redis, No Cron, Postgres, ES)
      │
[0:45 - 1:30] Google & Email Login Flow (Sidebar profile sync)
      │
[1:30 - 2:30] Composing Email + CSV Lead Parser + Send Later Popover
      │
[2:30 - 3:15] Real-Time Dashboard (Scheduled & Sent tabs) + Bull Board
      │
[3:15 - 4:15] 🔥 Disaster Recovery & Server Restart Survival Test
      │
[4:15 - 5:00] ⚡ Rate Limiting Under Load + Live Slack Notification
```

---

## 📝 Word-for-Word Speaking Script

### 0:00 – 0:45: Introduction & Core Architecture
* **On Screen**: Show the IDE / Terminal / Architecture diagram in `README.md`.
* **Spoken Script**:
  > *"Hi everyone, today I'm demonstrating our production-grade Full-Stack Email Job Scheduler built for ReachInbox.*
  >
  > *Our architecture is designed for scale and zero message loss. The backend is built with TypeScript and Express, utilizing BullMQ backed by Redis for delayed job scheduling—with strictly zero cron jobs. All persistent state is tracked in PostgreSQL via Prisma ORM, full-text search is indexed via Elasticsearch 8, emails are dispatched via Ethereal fake SMTP, and rate-limit spikes trigger live notifications directly to Slack.*
  >
  > *The frontend is a pixel-perfect Next.js 14 dashboard strictly matching the provided Figma designs. Let's dive right into the live application."*

---

### 0:45 – 1:30: User Authentication (Figma Screen 1)
* **On Screen**: Open `http://localhost:3000/login`.
* **Action**: Show the Login Card.
* **Spoken Script**:
  > *"Here is the Login screen matching Figma Screen 1. We support both real Google OAuth login and email authentication.*
  >
  > *Let's log in using our verified account: `oliver.brown@domain.io` with password `password123`. When we hit Login, the system issues an HTTP-only JWT session, directs us to the dashboard, and you can see in the left sidebar our stylized 'ONB' logo, the user profile for Oliver Brown with his avatar and email, and the "+ Compose" button."*

---

### 1:30 – 2:30: Compose New Email, CSV Lead Parser & Send Later (Figma Screen 3)
* **On Screen**: Click **"+ Compose"** to open the modal.
* **Action**:
  1. Show "From" dropdown (`oliver.brown@domain.io`).
  2. Upload a sample `.csv` lead file or enter recipients. Point out the badge: `✓ X email addresses detected`.
  3. Enter subject: *"Product Demo Follow-Up"*.
  4. Point out the inline boxes for **"Delay between 2 emails: 2s"** and **"Hourly Limit: 200"**.
  5. Format some text using the Rich Text toolbar (Bold, Italic, Bullet lists).
  6. Click the **Clock icon** to toggle the floating **"Send Later"** popover.
  7. Show the date-time picker and presets (*Tomorrow*, *10:00 AM*, *11:00 AM*, *3:00 PM*). Click **"Tomorrow, 10:00 AM"** and click **Done**.
  8. Click **"Send Later"**.
* **Spoken Script**:
  > *"Clicking Compose opens our rich modal matching Figma Screen 3. Notice the sender dropdown selector allowing multi-sender campaigns.*
  >
  > *When uploading a CSV of leads, our parser extracts and deduplicates email addresses in real time. We have inline provider throttling controls—specifying a 2-second minimum delay between sends and a configurable hourly rate limit.*
  >
  > *Clicking the clock icon opens the 'Send Later' popover where we can pick an exact date and time or select quick presets. Clicking Send Later schedules the delayed jobs into BullMQ without any cron overhead."*

---

### 2:30 – 3:15: Dashboard & Real-Time Queue Observability (Figma Screens 2, 4, 5 & Bull Board)
* **On Screen**:
  1. Show **Scheduled** tab (`http://localhost:3000/dashboard/scheduled`). Point out the orange time badge (`🕒 Tue 9:15:12 AM`) and star icon.
  2. Type a query in the top search bar (e.g. *"Meeting"*) to show instant **Elasticsearch** results.
  3. Click an email row to show **Figma Screen 5** (Detail View with the `$25,000 investment` banner and attachment cards).
  4. Switch to a new browser tab and open **Bull Board** at `http://localhost:5000/admin/queues` (Login: `admin / adminpassword`).
* **Spoken Script**:
  > *"Under the Scheduled tab, we see our clean rows with amber scheduled timestamp badges matching Figma Screen 2. In the top bar, our debounced Elasticsearch search instantly filters results across recipients, subjects, and email bodies.*
  >
  > *Clicking any email opens the full detail view matching Figma Screen 5 with formatted HTML and attachment cards.*
  >
  > *Now let's open Bull Board at `localhost:5000/admin/queues`. Here we have real-time visibility into the queue: we can monitor active workers, waiting jobs, and delayed jobs counting down live in Redis."*

---

### 3:15 – 4:15: Disaster Recovery & Server Restart Survival (Crucial Demonstration)
* **On Screen**: Split screen with Terminal on the left and Browser / Bull Board on the right.
* **Action**:
  1. Show a scheduled email counting down in the queue for 30 seconds in the future.
  2. Go to the terminal running the API and hit **`Ctrl + C`** to kill the backend server completely.
  3. Show the server is completely offline (refresh API health or Bull Board to show `Connection refused`).
  4. Point out that Redis is still holding the delayed job in its Sorted Set.
  5. Restart the server with `npm run dev:api`.
  6. Show the log: *BullMQ Worker reconnected to Redis*.
  7. Wait for the scheduled second to arrive: watch the job dispatch live on time and transition to `SENT` in the dashboard!
* **Spoken Script**:
  > *"Now for a critical requirement: Disaster Recovery. What happens if our server abruptly crashes?*
  >
  > *I've scheduled an email for 30 seconds from now. Right now, I will abruptly terminate the backend server with Ctrl+C. The server is completely dead.*
  >
  > *Because delayed jobs are persisted in Redis with Append-Only File logging, our job state and exact target timestamp remain intact. Now I restart the server. As soon as it boots, BullMQ reconnects, evaluates the timer, and dispatches the email at the exact scheduled second without restarting from Day 1 or sending duplicates. The email is marked SENT and an authentic Ethereal preview link is generated."*

---

### 4:15 – 5:00: Hourly Rate Limiting Under Load & Live Slack Notification
* **On Screen**:
  1. Show the **"Slack Alerts"** widget in the sidebar (connected).
  2. Trigger a batch schedule exceeding the sender's hourly limit (or demonstrate the rate-limit test scenario).
  3. Show the terminal logs: `[EVENT: rate_limit_reached]` with computed next window.
  4. Show the live **Slack message** appearing in your Slack channel:
     `⚠️ ReachInbox Scheduler Rate Limit Alert: Email rate limit reached for sender... Remaining queued emails will continue in the next available window.`
  5. Open the **Sent** tab and click **"Open in Ethereal Mail"** to show the live rendered HTML email in the browser.
* **Spoken Script**:
  > *"Finally, let's examine our behavior under rate limiting. When a sender exceeds their hourly limit, our scheduler never drops or permanently fails jobs. Instead, it computes the milliseconds remaining until the top of the next hour, transitions the job state to RESCHEDULED, and delays it into the next window.*
  >
  > *At the exact second the limit is breached, the system fires a live alert directly into our connected Slack channel through Slack OAuth.*
  >
  > *In the Sent tab, clicking 'Open in Ethereal' opens the rendered test email in our browser.*
  >
  > *To conclude, the entire test suite passes 20 out of 20 tests. Thank you for your time!"*

---

## 🛠️ Recording Tips & Setup Checklist

1. **Pre-populate Data**: Run `npm run test` beforehand to ensure all tests pass.
2. **Resolution**: Record at 1080p (1920x1080) with clear audio.
3. **Tabs to Have Pre-Opened**:
   * Tab 1: `http://localhost:3000/login`
   * Tab 2: `http://localhost:5000/admin/queues` (Bull Board logged in)
   * Tab 3: Slack workspace / channel open to show the alert arrival.
4. **Duration**: Keep it strictly under 5:00 minutes as specified in the rubric.
