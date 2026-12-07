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

  it('keeps the Google Sheet sync off unless switched on', async () => {
    delete process.env.SHEETS_SYNC_ENABLED
    expect((await loadEnv()).env.SHEETS_SYNC_ENABLED).toBe(false)
  })
})

describe('log masking', () => {
  it('never logs a customer’s name, phone, message or full email', () => {
    const out = redact({ leadId: 'AXL-000001', name: 'Navdeep', phone: '9876543210', email: 'navdeep@example.com', message: 'hi', nested: { authorization: 'Bearer x' } })
    expect(out).toEqual({ leadId: 'AXL-000001', name: '[redacted]', phone: '[redacted]', email: 'n***@example.com', message: '[redacted]', nested: { authorization: '[redacted]' } })
  })
})
