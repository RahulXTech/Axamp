// POST /api/leads end to end, against an in-memory MongoDB
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { AutomationJob, Lead } from '../src/models/index.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { auditBody, auth, contactBody } from './helpers/fixtures.js'

const app = createApp()
const post = (body, headers = auth) => request(app).post('/api/leads').set(headers).send(body)

beforeAll(startDb)
afterAll(stopDb)
beforeEach(clearDb)

describe('health', () => {
  it('reports ok with the database connected, and no private data', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true, data: { status: 'ok', database: 'connected' } })
  })
})

describe('authentication', () => {
  it('refuses a request with no key', async () => {
    const res = await post(contactBody(), {})
    expect(res.status).toBe(401)
    expect(res.body).toMatchObject({ success: false, error: { code: 'UNAUTHORIZED' } })
    expect(await Lead.countDocuments()).toBe(0)
  })

  it('refuses a wrong key', async () => {
    const res = await post(contactBody(), { Authorization: 'Bearer wrong-key' })
    expect(res.status).toBe(401)
  })

  it('accepts the key in X-API-Key too', async () => {
    const res = await post(contactBody(), { 'X-API-Key': auth.Authorization.slice(7) })
    expect(res.status).toBe(201)
  })
})

describe('validation (same rules and messages as /api/contact)', () => {
  it.each([
    [{ name: '' }, 'Please add your name and a valid phone number.'],
    [{ phone: '12345' }, 'Please add your name and a valid phone number.'],
    [{ phone: '1234567890123456' }, 'Please add your name and a valid phone number.'],
    [{ email: 'not-an-email' }, 'Please add a valid email address.'],
    [{ email: '' }, 'Please add a valid email address.'],
  ])('rejects %o', async (change, message) => {
    const res = await post({ ...contactBody(), ...change })
    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ success: false, message, error: { code: 'VALIDATION_ERROR' } })
    expect(await Lead.countDocuments()).toBe(0)
  })

  it('rejects broken JSON', async () => {
    const res = await request(app).post('/api/leads').set(auth).set('Content-Type', 'application/json').send('{"name":')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_JSON')
  })

  it('trims and caps long text instead of refusing it, like the existing mailer', async () => {
    const res = await post({ ...contactBody(), name: `  ${'A'.repeat(150)}  `, message: 'x'.repeat(5000) })
    expect(res.status).toBe(201)
    const lead = await Lead.findOne()
    expect(lead.name).toHaveLength(100)
    expect(lead.message).toHaveLength(3000)
  })

  it('keeps unknown simple fields and ignores nested objects', async () => {
    await post({ ...contactBody(), utm_source: 'instagram', $where: { evil: 1 }, nested: { a: 1 } })
    const lead = await Lead.findOne().lean()
    expect(lead.extraFields).toEqual({ utm_source: 'instagram' })
  })
})

describe('contact page lead', () => {
  it('saves every field, with no PDF or email planned and no job queued', async () => {
    const res = await post(contactBody())
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      success: true,
      message: 'Lead received',
      data: { duplicate: false, kind: 'contact', automation: { pdfStatus: 'not_required', emailStatus: 'not_required', sheetsStatus: 'not_required' } },
    })
    expect(res.body.data.leadId).toMatch(/^AXL-\d{6}$/)

    const lead = await Lead.findOne({ leadId: res.body.data.leadId }).lean()
    expect(lead).toMatchObject({
      kind: 'contact',
      name: 'Priya Mehta',
      email: 'Priya@Example.com',
      emailNormalized: 'priya@example.com',
      phone: '+91 98765 43210',
      phoneDigits: '919876543210',
      business: 'Mehta Builders',
      industry: 'Real Estate',
      needs: ['Performance marketing', 'UGC content creation'],
      budget: '₹1L – ₹2L',
      contactMethod: 'WhatsApp',
      message: 'Launching a new tower in Noida next month.',
      source: 'contact form',
    })
    expect(lead.submittedAt).toBeInstanceOf(Date)
    expect(await AutomationJob.countDocuments()).toBe(0)
  })
})

describe('Get Audit lead', () => {
  it('saves the lead, its answers and numbers, and queues one PDF + email job', async () => {
    const res = await post(auditBody())
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ kind: 'audit', automation: { pdfStatus: 'pending', emailStatus: 'pending', sheetsStatus: 'legacy' } })

    const lead = await Lead.findOne({ leadId: res.body.data.leadId }).lean()
    expect(lead.source).toBe('Lead loss report — Find the reason')
    expect(lead.reportSections).toHaveLength(2)
    expect(lead.reportSections[0].rows[0]).toEqual(['I am', 'Channel Partner'])
    expect(lead.audit).toMatchObject({
      valid: true,
      answers: { category: { id: 'channel-partner' }, project: { id: 'commercial' }, ticket: { id: '2cr' }, platform: { id: 'meta' }, leads: { perDay: 20 } },
      numbers: { leadsPerMonth: 600, siteVisits: 24, leadLoss: 576 },
    })

    const jobs = await AutomationJob.find().lean()
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ type: 'audit-report', leadId: lead.leadId, status: 'queued', attempts: 0, uniqueKey: `audit-report:${lead.leadId}` })
  })

  it('still saves an audit lead whose report link is missing, but plans no PDF', async () => {
    const res = await post({ ...auditBody(), message: '' })
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ kind: 'audit', automation: { pdfStatus: 'skipped', emailStatus: 'skipped' } })
    const lead = await Lead.findOne().lean()
    expect(lead.audit.valid).toBe(false)
    expect(lead.automation.lastError).toMatch(/No report link/)
    expect(await AutomationJob.countDocuments()).toBe(0)
  })

  it('records the forwarding server’s submit time and request details', async () => {
    const submittedAt = '2026-12-07T10:15:00.000Z'
    await post({ ...auditBody(), submittedAt, request: { receivedVia: 'contact-php', ip: '203.0.113.9', userAgent: 'Mozilla/5.0' } })
    const lead = await Lead.findOne().lean()
    expect(lead.submittedAt.toISOString()).toBe(submittedAt)
    expect(lead.request).toMatchObject({ receivedVia: 'contact-php', ip: '203.0.113.9' })
  })
})

describe('errors', () => {
  it('answers unknown routes with JSON', async () => {
    const res = await request(app).get('/api/nope')
    expect(res.status).toBe(404)
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } })
  })
})
