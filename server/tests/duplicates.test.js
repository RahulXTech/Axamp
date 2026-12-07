// Retried requests never make a second lead or a second job; real repeat enquiries do
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../src/app.js'
import { AutomationJob, Lead } from '../src/models/index.js'
import { createLead } from '../src/services/leadService.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { auditBody, auth, contactBody } from './helpers/fixtures.js'

const app = createApp()
const post = (body, headers = {}) => request(app).post('/api/leads').set({ ...auth, ...headers }).send(body)

// What the validation middleware hands the service
const clean = (body) => ({ business: '', industry: '', budget: '', method: '', source: '', needs: [], report: [], reportUrl: '', ...body })

beforeAll(startDb)
afterAll(stopDb)
beforeEach(async () => {
  vi.restoreAllMocks()
  await clearDb()
})

describe('Idempotency-Key', () => {
  it('returns the same lead for the same key', async () => {
    const first = await post(auditBody(), { 'Idempotency-Key': 'php-req-0001' })
    const again = await post(auditBody(), { 'Idempotency-Key': 'php-req-0001' })
    expect(first.status).toBe(201)
    expect(again.status).toBe(200)
    expect(again.body.data).toMatchObject({ leadId: first.body.data.leadId, duplicate: true })
    expect(again.body.message).toBe('Lead already received')
    expect(await Lead.countDocuments()).toBe(1)
    expect(await AutomationJob.countDocuments()).toBe(1)
  })

  it('refuses a malformed key', async () => {
    const res = await post(auditBody(), { 'Idempotency-Key': 'bad key with spaces' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_IDEMPOTENCY_KEY')
  })
})

describe('without a key', () => {
  it('treats the same submission again as a retry', async () => {
    const first = await post(contactBody())
    const again = await post(contactBody())
    expect(again.status).toBe(200)
    expect(again.body.data.leadId).toBe(first.body.data.leadId)
    expect(await Lead.countDocuments()).toBe(1)
  })

  it('matches the email case-insensitively and the phone by its digits', async () => {
    await post(contactBody())
    const again = await post({ ...contactBody(), email: 'PRIYA@example.COM', phone: '+91-9876543210' })
    expect(again.body.data.duplicate).toBe(true)
  })

  it('creates one lead and one job when ten copies arrive at once', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => post(auditBody())))
    expect(results.every((r) => r.body.success)).toBe(true)
    expect(new Set(results.map((r) => r.body.data.leadId)).size).toBe(1)
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    expect(await Lead.countDocuments()).toBe(1)
    expect(await AutomationJob.countDocuments()).toBe(1)
  })

  it('keeps a real repeat enquiry: same person, different answers', async () => {
    await post(auditBody())
    const other = await post(auditBody('who=developer&project=residential&ticket=1cr&platform=google&leads=50&funnel=35-13-10-27-11'))
    expect(other.status).toBe(201)
    expect(await Lead.countDocuments()).toBe(2)
    expect(await AutomationJob.countDocuments()).toBe(2)
  })

  it('keeps a real repeat enquiry: the same form from the same person later on', async () => {
    const t0 = Date.parse('2026-12-07T10:00:00Z')
    const a = await createLead(clean(contactBody()), { now: t0 })
    const b = await createLead(clean(contactBody()), { now: t0 + 5 * 60 * 1000 }) // 5 min later: retry
    const c = await createLead(clean(contactBody()), { now: t0 + 16 * 60 * 1000 }) // 16 min later: new enquiry
    expect(b.duplicate).toBe(true)
    expect(b.lead.leadId).toBe(a.lead.leadId)
    expect(c.duplicate).toBe(false)
    expect(c.lead.leadId).not.toBe(a.lead.leadId)
  })

  it('catches a retry that crosses a window boundary', async () => {
    const boundary = Math.ceil(Date.parse('2026-12-07T10:00:00Z') / (15 * 60 * 1000)) * 15 * 60 * 1000
    const a = await createLead(clean(contactBody()), { now: boundary - 1000 })
    const b = await createLead(clean(contactBody()), { now: boundary + 1000 })
    expect(b.duplicate).toBe(true)
    expect(b.lead.leadId).toBe(a.lead.leadId)
  })
})

describe('queueing failures', () => {
  it('keeps the lead when queueing fails, records why, and a retry queues it', async () => {
    const spy = vi.spyOn(AutomationJob, 'create').mockRejectedValueOnce(new Error('queue down'))

    const first = await post(auditBody())
    expect(first.status).toBe(201) // the visitor's lead is safe
    let lead = await Lead.findOne().lean()
    expect(lead.automation.lastError).toMatch(/Could not queue automation: queue down/)
    expect(await AutomationJob.countDocuments()).toBe(0)

    spy.mockRestore()
    const retry = await post(auditBody())
    expect(retry.body.data).toMatchObject({ leadId: first.body.data.leadId, duplicate: true })
    expect(await AutomationJob.countDocuments()).toBe(1)
    lead = await Lead.findOne().lean()
    expect(lead.automation.lastError).toBeUndefined()
  })
})
