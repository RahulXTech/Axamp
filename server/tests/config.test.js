// Settings checks and log masking
import { afterEach, describe, expect, it, vi } from 'vitest'

import { redact } from '../src/utils/logger.js'

const original = { ...process.env }
afterEach(() => {
  process.env = { ...original }
  vi.resetModules()
})

// A fresh copy of the settings module, read with the environment the test just set
const loadEnv = () => {
  vi.resetModules()
  return import('../src/config/environment.js')
}

describe('settings', () => {
  it('refuses to start in production without the database and ingest key', async () => {
    Object.assign(process.env, { NODE_ENV: 'production', MONGODB_URI: '', INGEST_API_KEY: '' })
    await expect(loadEnv()).rejects.toThrow(/MONGODB_URI, INGEST_API_KEY/)
  })

  it('refuses short keys in production', async () => {
    Object.assign(process.env, { NODE_ENV: 'production', MONGODB_URI: 'mongodb://x/db', INGEST_API_KEY: 'short' })
    await expect(loadEnv()).rejects.toThrow(/at least 32/)
  })

  it('keeps email off by default, from business@ with BCC and reply-to business@', async () => {
    for (const k of ['EMAIL_MODE', 'EMAIL_FROM', 'EMAIL_REPLY_TO', 'EMAIL_BCC']) delete process.env[k]
    const { env } = await loadEnv()
    expect(env).toMatchObject({ EMAIL_MODE: 'off', EMAIL_FROM: 'AXAMP <business@axamp.com>', EMAIL_REPLY_TO: 'business@axamp.com', EMAIL_BCC: ['business@axamp.com'] })
  })

  it('never reads server/.env under the test runner, so real credentials cannot reach a test', async () => {
    const config = vi.fn(() => ({}))
    vi.doMock('dotenv', () => ({ default: { config }, config }))
    try {
      await loadEnv()
      expect(config).not.toHaveBeenCalled()
    } finally {
      vi.doUnmock('dotenv')
    }
  })

  it('needs a Resend key to send, and a test inbox for test mode', async () => {
    Object.assign(process.env, { EMAIL_MODE: 'live', RESEND_API_KEY: '' })
    await expect(loadEnv()).rejects.toThrow(/needs RESEND_API_KEY/)
    Object.assign(process.env, { EMAIL_MODE: 'test', RESEND_API_KEY: 're_x', EMAIL_TEST_RECIPIENT: '' })
    await expect(loadEnv()).rejects.toThrow(/needs EMAIL_TEST_RECIPIENT/)
  })

  it('refuses malformed email settings', async () => {
    Object.assign(process.env, { EMAIL_BCC: 'business@axamp.com, not-an-email' })
    await expect(loadEnv()).rejects.toThrow(/EMAIL_BCC/)
    Object.assign(process.env, { EMAIL_BCC: '', EMAIL_FROM: 'AXAMP' })
    await expect(loadEnv()).rejects.toThrow(/EMAIL_FROM/)
  })

  it('allows no BCC', async () => {
    Object.assign(process.env, { EMAIL_BCC: '' })
    expect((await loadEnv()).env.EMAIL_BCC).toEqual([])
  })

  it('keeps the Google Sheet sync off unless switched on', async () => {
    delete process.env.SHEETS_SYNC_ENABLED
    expect((await loadEnv()).env.SHEETS_SYNC_ENABLED).toBe(false)
  })

  it('needs the Apps Script URL and secret to switch the Sheet sync on', async () => {
    Object.assign(process.env, { SHEETS_SYNC_ENABLED: 'true', GOOGLE_SHEETS_WEB_APP_URL: '', GOOGLE_SHEETS_SECRET: '' })
    await expect(loadEnv()).rejects.toThrow(/needs GOOGLE_SHEETS_WEB_APP_URL and GOOGLE_SHEETS_SECRET/)
  })

  it('has worker defaults that suit a cron run every minute', async () => {
    for (const k of ['WORKER_MAX_RUN_SECONDS', 'JOB_LOCK_MINUTES', 'JOB_MAX_ATTEMPTS', 'JOB_RETRY_BASE_SECONDS', 'JOB_RETRY_MAX_SECONDS']) delete process.env[k]
    const { env } = await loadEnv()
    expect(env).toMatchObject({ WORKER_MAX_RUN_SECONDS: 50, JOB_LOCK_MINUTES: 10, JOB_MAX_ATTEMPTS: 8, JOB_RETRY_BASE_SECONDS: 120, JOB_RETRY_MAX_SECONDS: 7200 })
  })
})

describe('log masking', () => {
  it('never logs a customer’s name, phone, message or full email', () => {
    const out = redact({ leadId: 'AXL-000001', name: 'Navdeep', phone: '9876543210', email: 'navdeep@example.com', message: 'hi', nested: { authorization: 'Bearer x' } })
    expect(out).toEqual({ leadId: 'AXL-000001', name: '[redacted]', phone: '[redacted]', email: 'n***@example.com', message: '[redacted]', nested: { authorization: '[redacted]' } })
  })
})
