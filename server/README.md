# AXAMP lead automation backend

Stores every website lead in MongoDB, then works in the background:
the personalised Lead Leakage Audit PDF, the email that sends it (Resend),
and the Google Sheet row.

```
Website form ─▶ contact.php ─▶ POST /api/leads ─▶ lead saved + job queued ─▶ reply (fast)
                                                        │
                       cron, every minute: npm run worker:once
                                                        ▼
                                   PDF ─▶ email (Resend) ─▶ records updated
                                   Google Sheet row (when SHEETS_SYNC_ENABLED)
```

## Commands

| Command | What it does |
|---|---|
| `npm start` | The API |
| `npm run worker:once` | Works through the due jobs, then exits. Cron runs this every minute. |
| `npm run worker` | The same, always on (a host with a process manager) |
| `npm run jobs` | The queue at a glance: counts, oldest waiting job, latest failures |
| `npm run jobs -- retry AXL-000123` | Put that lead's failed jobs back in the queue (after fixing the cause) |
| `npm run jobs -- retry-all` | Put every failed job back |
| `npm test` | All tests (in-memory MongoDB; the network is blocked, so nothing is ever sent) |
| `npm run pdf:sample` / `npm run email:sample` | Write a sample PDF / email to look at |

Settings: copy `.env.example` to `.env` and fill it in. `.env` is never committed.

## The background worker

Jobs live in MongoDB (`automationJobs`), not in memory or Redis, so a restart loses nothing.

- **One job per lead and type.** Sending a form twice, or a retried request, never queues the work twice.
- **Retries.** A temporary failure (Resend or Google down, a timeout, a rate limit) is retried after 2, 4, 8, 16, 32, 64, then 120 minutes. A job is marked `dead` after `JOB_MAX_ATTEMPTS` tries (8, about four hours).
- **Permanent failures.** An invalid address, for example, is marked `failed` straight away and not retried.
- **Lead progress.** The lead shows each step: `automation.pdfStatus`, `emailStatus` and `sheetsStatus`, plus `lastError`.
- **Crashes.** A worker that dies mid-job leaves the job locked. The next run takes it over after `JOB_LOCK_MINUTES` (10).
- **No double emails.** Each email has an idempotency key, so a retry or a takeover can never send it twice.
- **Stopping.** SIGTERM or Ctrl+C finishes the job in hand, then exits. A second signal stops at once.
- **Email off.** With `EMAIL_MODE=off`, the PDF is still made and the email step shows `skipped`. Turning email on later does not email old leads. Send a specific one with `POST /api/leads/:id/email` (admin key).

### On Hostinger (cron)

hPanel → Advanced → Cron Jobs → every minute (`* * * * *`):

```
cd ~/axamp-api && /opt/alt/alt-nodejs22/root/usr/bin/node --import ./src/register.js src/worker/index.js --once >> ~/logs/axamp-worker.log 2>&1
```

Change `~/axamp-api` to wherever the server folder is uploaded. It must be outside `public_html`.

- Each run stops taking new jobs after `WORKER_MAX_RUN_SECONDS` (50), so runs don't pile up.
- Runs that do overlap are safe, because each job is claimed by one worker only.
- The last line of each run is a summary: `"msg":"Worker finished","processed":…`.
- If `npm run jobs` shows the oldest due job waiting for minutes, the cron isn't running.

## Google Sheet

Off by default (`SHEETS_SYNC_ENABLED=false`): the website's `contact.php` still writes the row itself.

When switched on, the worker writes the same row through the same Apps Script web app, column for column. Before switching it on, turn off contact.php's own Sheet write, or every lead gets two rows.
