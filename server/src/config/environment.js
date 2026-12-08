/*
 * Every setting the backend reads, checked once at start-up.
 * Values come from server/.env (never committed) or the host's environment.
 * Nothing here is VITE_-prefixed or imported by the website, so none of it
 * can reach the browser.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { z } from 'zod'

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// server/.env — values already set in the real environment win (dotenv never overwrites them).
// Tests never read it, so real credentials cannot reach the test suite.
if (!process.env.VITEST) dotenv.config({ path: path.join(serverRoot, '.env'), quiet: true })

const bool = (fallback) =>
  z
    .string()
    .optional()
    .transform((v) => (v == null || v.trim() === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase())))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  // Hosts in front of the app (Render, Railway, nginx …) — needed for the right client IP in rate limits
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),

  MONGODB_URI: z.string().trim().optional(),

  // contact.php (Hostinger) → POST /api/leads, server to server
  INGEST_API_KEY: z.string().trim().optional(),
  // Admin APIs (lead list, stats …) — later phases
  ADMIN_API_KEY: z.string().trim().optional(),

  // The same visitor sending the same thing again within this many minutes counts as a retry, not a new lead
  DUPLICATE_WINDOW_MINUTES: z.coerce.number().int().min(1).max(24 * 60).default(15),

  // Off until the migration is approved: the website's contact.php still writes the Google Sheet row
  SHEETS_SYNC_ENABLED: bool(false),
  // The same Apps Script web app contact.php uses (docs/google-apps-script.gs)
  GOOGLE_SHEETS_WEB_APP_URL: z.string().trim().url().optional().or(z.literal('').transform(() => undefined)),
  GOOGLE_SHEETS_SECRET: z.string().trim().optional(),

  // ─── Background worker (npm run worker:once from cron, or npm run worker) ───
  // A cron run stops taking new jobs after this many seconds (cron starts the next run every minute)
  WORKER_MAX_RUN_SECONDS: z.coerce.number().int().min(15).max(3600).default(50),
  // npm run worker (always-on): how often to look for new jobs when idle
  WORKER_POLL_SECONDS: z.coerce.number().int().min(1).max(300).default(5),
  // A job held longer than this was left by a crashed worker and is picked up again
  JOB_LOCK_MINUTES: z.coerce.number().int().min(1).max(120).default(10),
  // Tries per job before it is marked dead (8 ≈ four hours of retries with the delays below)
  JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(8),
  // Retry delays double from this, up to the maximum: 2, 4, 8, 16, 32, 64, 120 min
  JOB_RETRY_BASE_SECONDS: z.coerce.number().int().min(1).default(120),
  JOB_RETRY_MAX_SECONDS: z.coerce.number().int().min(1).default(2 * 3600),

  // Where generated PDFs are kept: a private folder, never one the web server serves
  // (on Hostinger: outside public_html). Relative paths are from the server folder.
  REPORT_STORAGE_PATH: z.string().trim().default('storage/reports'),

  // ─── Email (Resend) ───
  // off  = nothing is sent (default)
  // test = every email goes to EMAIL_TEST_RECIPIENT instead of the customer, no BCC
  // live = customers get their email (only once axamp.com is verified in Resend and sending is approved)
  EMAIL_MODE: z.enum(['off', 'test', 'live']).default('off'),
  RESEND_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().default('AXAMP <business@axamp.com>'),
  EMAIL_REPLY_TO: z.string().trim().email().default('business@axamp.com'),
  // Comma-separated; a copy of every customer email (not in test mode). Empty = no BCC.
  EMAIL_BCC: z
    .string()
    .optional()
    .transform((v) => (v == null ? 'business@axamp.com' : v))
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.string().email())),
  EMAIL_TEST_RECIPIENT: z.string().trim().email().optional().or(z.literal('').transform(() => undefined)),
  // Resend → Webhooks → the endpoint's signing secret (whsec_…). Without it the webhook endpoint answers 503.
  RESEND_WEBHOOK_SECRET: z.string().trim().optional(),

  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

function load() {
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid backend settings — ${issues}`)
  }
  const env = parsed.data

  if (env.NODE_ENV === 'production') {
    const missing = ['MONGODB_URI', 'INGEST_API_KEY'].filter((k) => !env[k])
    if (missing.length) throw new Error(`Missing required settings: ${missing.join(', ')}`)
    for (const k of ['INGEST_API_KEY', 'ADMIN_API_KEY']) {
      if (env[k] && env[k].length < 32) throw new Error(`${k} must be at least 32 characters`)
    }
  }
  if (env.SHEETS_SYNC_ENABLED && !(env.GOOGLE_SHEETS_WEB_APP_URL && env.GOOGLE_SHEETS_SECRET)) {
    throw new Error('SHEETS_SYNC_ENABLED needs GOOGLE_SHEETS_WEB_APP_URL and GOOGLE_SHEETS_SECRET')
  }
  if (env.EMAIL_MODE !== 'off' && !env.RESEND_API_KEY) throw new Error(`EMAIL_MODE=${env.EMAIL_MODE} needs RESEND_API_KEY`)
  if (env.EMAIL_MODE === 'test' && !env.EMAIL_TEST_RECIPIENT) throw new Error('EMAIL_MODE=test needs EMAIL_TEST_RECIPIENT (the inbox that gets every test email)')
  if (!/<[^<>@\s]+@[^<>@\s]+>$|^[^<>@\s]+@[^<>@\s]+$/.test(env.EMAIL_FROM)) throw new Error('EMAIL_FROM must look like "AXAMP <business@axamp.com>"')
  return env
}

export const env = load()
export const paths = { serverRoot }
