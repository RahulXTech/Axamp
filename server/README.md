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

## API

Every reply is `{ success, message?, data }`; errors are `{ success: false, message, error: { code, details? } }`.
Admin endpoints need `Authorization: Bearer <ADMIN_API_KEY>`. `:id` is a Lead ID (`AXL-000123`).

| Endpoint | Key | What it does |
|---|---|---|
| `POST /api/leads` | ingest | A new lead from the website's server (contact.php) |
| `GET /api/leads` | admin | Leads, newest first; filters below, `page`, `limit` (max 100) |
| `GET /api/leads/:id` | admin | One lead: answers, PDFs, emails, jobs |
| `GET /api/leads/:id/activity` | admin | Everything that happened to it, in order |
| `GET /api/leads/:id/report` | admin | Download its PDF (`?disposition=inline` to view) |
| `POST /api/leads/:id/report` | admin | Make the PDF now (`?force=1` for a fresh one) |
| `GET /api/leads/:id/email/preview` | admin | The email as the customer sees it (`?format=text`) |
| `POST /api/leads/:id/email` | admin | Send it now (once; `?force=1` to send again) |
| `POST /api/leads/:id/resend-email` | admin | Send it again |
| `GET /api/automation/stats` | admin | Totals: leads, PDFs, emails sent / delivered / opened / clicked / bounced / failed, pending jobs |
| `GET /api/automation/jobs` | admin | Queue jobs (`status`, `type`, `leadId`, `page`, `limit`) |
| `POST /api/automation/jobs/:jobId/retry` | admin | Put a failed or dead job back in the queue |
| `POST /api/webhooks/resend` | Resend signature | Delivery events from Resend |
| `GET /api/health` | — | Up, and the database connected |

**Filters** (lead list and stats):
- `from`, `to`: `2026-12-08` means that whole day in India time; full ISO times also work.
- `category`: `developer`, `channel-partner` or `other`.
- `kind`: `audit` or `contact`.
- `leadId`.
- `pdfStatus`, `emailStep`, `sheetsStatus`: the automation steps.
- `emailStatus`: how far the latest email got (`sent`, `delivered`, `opened`, `clicked`, `bounced`, `complained`, `failed` …).

Unknown filters are refused with a 400, so a typo never silently returns everything. Emails sent in test mode are counted separately (`testEmails`).

## Delivery tracking (Resend webhooks)

Resend → Webhooks → Add endpoint:
- URL: `https://<the API's address>/api/webhooks/resend`.
- Events: all `email.*`.
- Copy the signing secret into `RESEND_WEBHOOK_SECRET`. Until it is set, the endpoint answers 503 and Resend keeps retrying.

How events are handled:
- **Verification.** Every request is checked with Svix, Resend's documented method, over the raw body. A wrong or replayed signature (more than 5 minutes old) is refused.
- **Duplicates.** Each event is stored once, keyed on `svix-id`.
- **History.** Every event is kept in `emailEvents`, linked to its email and lead.
- **Status.** An email's status only moves forwards (sent → delivered → opened → clicked). A bounce, complaint or failure always wins.
- **Bounces.** A bounced or complained address is never emailed again.
- **Accepted is not delivered.** `emailsSent` counts emails Resend accepted. Only the `delivered` event means the recipient's mail server took it.
- **Opens are a rough signal.** An open only means the tracking image loaded. Apple Mail Privacy Protection and company mail scanners load it automatically, and many mail apps block it, so it is not proof that a person read the email.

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

## Connecting the website

The website's contact handler, `public/api/contact.php` on Hostinger (and its Node twin `api/contact.js` for `npm run dev`), also hands every valid lead to `POST /api/leads`. This is extra:
- The team notification email and the Google Sheet row work exactly as before.
- The visitor's answer never depends on the backend. The lead is forwarded after the answer has been sent.
- A forward that fails is tried once more with the same `Idempotency-Key`, so it can never make two leads, and the error goes to the PHP error log.

Forwarding stays off until its two settings exist. On Hostinger, put them in a file **above** `public_html`, so no visitor can ever open it: `~/domains/axamp.com/axamp-lead-api.php`, next to the `public_html` folder.

```php
<?php
return [
    'LEADS_API_URL' => 'https://api.axamp.com',   // the backend's address — https only
    'LEADS_API_KEY' => '…the backend’s INGEST_API_KEY…',
];
```

A typo in that file only switches forwarding off; it can't break the contact form. To switch forwarding off, delete the file. For `npm run dev`, set `LEADS_API_URL` and `LEADS_API_KEY` in the website's `.env` instead.

## Rollout, step by step

Each step needs approval; nothing here is done automatically.

1. **Settings.**
   - Put the Atlas connection string, `INGEST_API_KEY` and `ADMIN_API_KEY` (32+ random characters each) in the server's environment.
   - Keep `EMAIL_MODE=off`.
2. **API.** Run the API as a Node.js app on Hostinger at an https address (e.g. `api.axamp.com`), outside `public_html`. Check `GET /api/health`.
3. **Worker.** Add the cron job (above). After a minute, `npm run jobs` should show the queue being worked.
4. **Shadow mode.**
   - Upload `axamp-lead-api.php`.
   - Leads now also land in MongoDB, and the PDFs are made, but no customer email goes out.
   - Compare MongoDB with the Sheet rows for a few days.
5. **Email domain.** Verify axamp.com in Resend (Domains → Add domain, add the DNS records it shows).
6. **Test mode.** Set `EMAIL_MODE=test` with `EMAIL_TEST_RECIPIENT` set to your own inbox. Every report email goes only there. Check a few.
7. **Delivery tracking.** Add the webhook (above) and set `RESEND_WEBHOOK_SECRET`.
8. **Live.** Set `EMAIL_MODE=live`. Customers get their report.
9. **Later: the Sheet.**
   - Turn off contact.php's own Sheet write and set `SHEETS_SYNC_ENABLED=true` at the same moment.
   - The backend then writes the rows, with retries.

Undo at any step:
- delete `axamp-lead-api.php`, or
- set `EMAIL_MODE=off`.

The website's own email and Sheet row never stopped working.
