// Phase 5 — admin APIs: lead list and filters, lead detail, activity, stats, jobs
import fs from 'node:fs'
import request from 'supertest'
import { Webhook } from 'svix'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../src/app.js'
import { env } from '../src/config/environment.js'
import { AutomationJob, Lead } from '../src/models/index.js'
import { storageRoot } from '../src/services/storageService.js'
import { runWorker } from '../src/worker/worker.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { fakeHttp, RESEND } from './helpers/fakeHttp.js'
import { auditBody, auth, contactBody } from './helpers/fixtures.js'

const app = createApp()
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789abcdef01234567890' }
const SECRET = `whsec_${Buffer.from('webhook-test-secret-0123456789ab').toString('base64')}`
const saved = { ...env }

const DEV_QUERY = 'who=developer&project=residential&ticket=10cr&platform=google&leads=100&funnel=40-15-11-24-7'
const newLead = async (body) => {
  const res = await request(app).post('/api/leads').set(auth).send(body)
  return Lead.findOne({ leadId: res.body.data.leadId })
}
// When the lead arrived (the date filters use it), set straight in the database
const arrivedAt = (lead, iso) => Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt: new Date(iso) } })
const get = (url) => request(app).get(url).set(ADMIN)
function webhook(type, emailId, data = {}) {
  const id = `msg_${Math.random().toString(36).slice(2)}`
  const at = new Date()
  const body = JSON.stringify({ type, created_at: at.toISOString(), data: { email_id: emailId, ...data } })
  return request(app)
    .post('/api/webhooks/resend')
    .set({ 'svix-id': id, 'svix-timestamp': String(Math.floor(at / 1000)), 'svix-signature': new Webhook(SECRET).sign(id, at, body), 'content-type': 'application/json' })
    .send(body)
}

beforeAll(startDb)
afterAll(async () => {
  await stopDb()
  fs.rmSync(storageRoot(), { recursive: true, force: true })
})
beforeEach(async () => {
  await clearDb()
  Object.assign(env, saved, { EMAIL_MODE: 'live', RESEND_WEBHOOK_SECRET: SECRET })
})
afterEach(() => {
  Object.assign(env, saved)
  vi.unstubAllGlobals()
})

/*
 * Five leads:
 *  A  channel partner, 1 Dec (India time), emailed → delivered, opened, clicked
 *  B  developer,       5 Dec, emailed → bounced
 *  C  channel partner, 8 Dec, email sent in test mode
 *  D  contact enquiry, 8 Dec
 *  E  channel partner, 8 Dec, job still waiting
 */
async function seed() {
  fakeHttp({ [RESEND]: [{ body: { id: 're_A' } }, { body: { id: 're_B' } }, { body: { id: 're_C' } }] })
  const A = await newLead(auditBody())
  const B = await newLead({ ...auditBody(DEV_QUERY), email: 'dev@example.com', name: 'Dev Builder' })
  const D = await newLead(contactBody())
  await runWorker({ once: true, workerId: 'seed' }) // A and B: PDF + live email
  env.EMAIL_MODE = 'test'
  const C = await newLead({ ...auditBody(), email: 'c@example.com', name: 'Cee Partner' })
  await runWorker({ once: true, workerId: 'seed' }) // C: PDF + test email
  env.EMAIL_MODE = 'live'
  const E = await newLead({ ...auditBody(), email: 'e@example.com', name: 'Eee Waiting' })

  await webhook('email.delivered', 're_A')
  await webhook('email.opened', 're_A')
  await webhook('email.clicked', 're_A', { click: { link: 'https://wa.me/918826088011', timestamp: new Date().toISOString() } })
  await webhook('email.bounced', 're_B', { bounce: { type: 'Permanent', message: 'No such mailbox' } })

  await arrivedAt(A, '2026-12-01T06:00:00Z')
  await arrivedAt(B, '2026-12-05T06:00:00Z')
  // 8 Dec 00:10 in India = 7 Dec 18:40 UTC: counts as 8 Dec
  await arrivedAt(C, '2026-12-07T18:40:00Z')
  await arrivedAt(D, '2026-12-08T06:00:00Z')
  await arrivedAt(E, '2026-12-08T07:00:00Z')
  vi.unstubAllGlobals()
  return { A, B, C, D, E }
}

describe('admin APIs need the admin key', () => {
  it.each([
    ['get', '/api/leads'],
    ['get', '/api/leads/AXL-000001'],
    ['get', '/api/leads/AXL-000001/activity'],
    ['post', '/api/leads/AXL-000001/resend-email'],
    ['get', '/api/automation/stats'],
    ['get', '/api/automation/jobs'],
    ['post', '/api/automation/jobs/0123456789abcdef01234567/retry'],
  ])('%s %s', async (method, url) => {
    expect((await request(app)[method](url)).status).toBe(401)
    expect((await request(app)[method](url).set(auth)).status).toBe(401) // the website's key is not enough
  })
})

describe('lead list', () => {
  it('lists leads newest first, a page at a time', async () => {
    const { A, B, C, D, E } = await seed()
    const res = await get('/api/leads?limit=2')
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(res.body.data).toMatchObject({ page: 1, limit: 2, total: 5, pages: 3 })
    expect(res.body.data.items.map((l) => l.leadId)).toEqual([E.leadId, D.leadId])
    expect((await get('/api/leads?limit=2&page=3')).body.data.items.map((l) => l.leadId)).toEqual([A.leadId])
    const first = res.body.data.items[0]
    expect(first).toMatchObject({ leadId: E.leadId, kind: 'audit', name: 'Eee Waiting', category: 'Channel Partner', automation: { pdfStatus: 'pending', emailStatus: 'pending' } })
    expect((await get('/api/leads?limit=100')).body.data.items.map((l) => l.leadId)).toEqual([E, D, C, B, A].map((l) => l.leadId))
  })

  it('filters by date (India days), category, kind, statuses and Lead ID', async () => {
    const { A, B, C, D, E } = await seed()
    const ids = async (q) => (await get(`/api/leads?${q}`)).body.data.items.map((l) => l.leadId).sort()

    expect(await ids('from=2026-12-08&to=2026-12-08')).toEqual([C.leadId, D.leadId, E.leadId].sort())
    expect(await ids('to=2026-12-05')).toEqual([A.leadId, B.leadId].sort())
    expect(await ids('category=developer')).toEqual([B.leadId])
    expect(await ids('kind=contact')).toEqual([D.leadId])
    expect(await ids('emailStatus=bounced')).toEqual([B.leadId])
    expect(await ids('emailStatus=clicked')).toEqual([A.leadId])
    expect(await ids('emailStep=failed')).toEqual([B.leadId])
    expect(await ids('pdfStatus=pending')).toEqual([E.leadId])
    expect(await ids(`leadId=${C.leadId}`)).toEqual([C.leadId])
    expect(await ids('category=channel-partner&from=2026-12-08')).toEqual([C.leadId, E.leadId].sort())
  })

  it('refuses unknown or malformed filters', async () => {
    for (const q of ['colour=red', 'from=yesterday', 'emailStatus=lost', 'limit=500', 'leadId=123', 'from=2026-12-09&to=2026-12-01', 'page=0']) {
      const res = await get(`/api/leads?${q}`)
      expect(res.status, q).toBe(400)
      expect(res.body.error.code).toBe('INVALID_QUERY')
    }
    expect((await get('/api/leads?colour=red')).body.error.details[0].message).toBe('Unknown filter: colour')
  })
})

describe('one lead', () => {
  it('shows the lead with its PDFs, emails and jobs, without internal keys or file paths', async () => {
    const { A } = await seed()
    const res = await get(`/api/leads/${A.leadId}`)
    expect(res.status).toBe(200)
    const d = res.body.data
    expect(d).toMatchObject({ leadId: A.leadId, name: 'Navdeep Thakral', kind: 'audit', automation: { emailDelivery: 'clicked' } })
    expect(d.audit.answers.category.id).toBe('channel-partner')
    expect(d.reports).toHaveLength(1)
    expect(d.reports[0]).toMatchObject({ status: 'generated', fileName: 'Navdeep_Thakral_LeadLeakageAudit_AXL-000001.pdf' })
    expect(d.emails[0]).toMatchObject({ status: 'clicked', providerMessageId: 're_A', openCount: 1, clickCount: 1, test: false })
    expect(d.emails[0].deliveredAt).toBeTruthy()
    expect(d.jobs[0]).toMatchObject({ type: 'audit-report', status: 'completed' })
    expect(d.notes.opens).toMatch(/not proof/)
    const raw = JSON.stringify(d)
    for (const secret of ['dedupeKey', 'idempotencyKey', 'storage', 'emailNormalized', storageRoot()]) expect(raw).not.toContain(secret)
    expect((await get('/api/leads/AXL-999999')).status).toBe(404)
    expect((await get('/api/leads/not-an-id')).status).toBe(400)
  })

  it('tells its story in order: form, queue, PDF, email, delivery, open, click', async () => {
    const { A } = await seed()
    const res = await get(`/api/leads/${A.leadId}/activity`)
    expect(res.status).toBe(200)
    const items = res.body.data.items
    const times = items.map((i) => new Date(i.at).getTime())
    expect([...times].sort((a, b) => a - b)).toEqual(times)
    const events = items.map((i) => `${i.source}:${i.event}`)
    for (const e of ['lead:submitted', 'lead:received', 'job:audit-report queued', 'job:audit-report started', 'pdf:generated', 'email:accepted by Resend', 'job:audit-report completed', 'resend:delivered', 'resend:opened', 'resend:clicked']) {
      expect(events).toContain(e)
    }
    expect(items.find((i) => i.event === 'opened').message).toMatch(/Apple Mail Privacy Protection/)
    expect(items.find((i) => i.event === 'clicked').message).toBe('https://wa.me/918826088011')
  })

  it('resends the email on request, as a new email', async () => {
    const { A } = await seed()
    const fetch = fakeHttp({ [RESEND]: [{ body: { id: 're_A2' } }] })[RESEND]
    const res = await request(app).post(`/api/leads/${A.leadId}/resend-email`).set(ADMIN)
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ duplicate: false, providerMessageId: 're_A2' })
    expect(fetch.mock.calls[0][1].headers['Idempotency-Key']).toBe(`audit-report:${A.leadId}:again-2`)
    expect((await Lead.findById(A._id)).automation.emailDelivery).toBe('sent')
  })
})

describe('stats', () => {
  it('totals the leads, PDFs and emails, keeping test emails apart', async () => {
    await seed()
    const res = await get('/api/automation/stats')
    expect(res.status).toBe(200)
    expect(res.body.data.totals).toEqual({
      leads: 5,
      auditLeads: 4,
      contactLeads: 1,
      pdfsGenerated: 3, // A, B, C (E's job hasn't run)
      emailsSent: 2, // A and B; C's was a test email
      emailsDelivered: 1,
      emailsOpened: 1,
      emailsClicked: 1,
      emailsBounced: 1,
      emailsComplained: 0,
      emailsFailed: 0,
      emailsSuppressed: 0,
      testEmails: 1, // C's
      pendingJobs: 1,
      failedJobs: 0,
    })
  })

  it('narrows every total to the filtered leads', async () => {
    const { B } = await seed()
    const dev = (await get('/api/automation/stats?category=developer')).body.data.totals
    expect(dev).toMatchObject({ leads: 1, pdfsGenerated: 1, emailsSent: 1, emailsBounced: 1, emailsDelivered: 0, pendingJobs: 0 })
    const today = (await get('/api/automation/stats?from=2026-12-08')).body.data
    expect(today.totals).toMatchObject({ leads: 3, contactLeads: 1, pendingJobs: 1, emailsSent: 0 })
    expect(today.byStatus.pdf).toMatchObject({ pending: 1, not_required: 1 })
    expect((await get(`/api/automation/stats?leadId=${B.leadId}`)).body.data.totals.leads).toBe(1)
    expect((await get('/api/automation/stats?page=2')).status).toBe(400)
  })
})

describe('jobs', () => {
  it('lists jobs with filters, and retries a dead one', async () => {
    const { E } = await seed()
    const waiting = (await get('/api/automation/jobs?status=queued')).body.data
    expect(waiting.total).toBe(1)
    expect(waiting.items[0]).toMatchObject({ leadId: E.leadId, type: 'audit-report', status: 'queued', attempts: 0 })
    expect(JSON.stringify(waiting)).not.toMatch(/history|Eee Waiting|e@example\.com/)

    const job = await AutomationJob.findOne({ leadId: E.leadId })
    const retry = (id) => request(app).post(`/api/automation/jobs/${id}/retry`).set(ADMIN)
    expect((await retry(job._id)).status).toBe(409) // queued, not failed
    await AutomationJob.updateOne({ _id: job._id }, { $set: { status: 'dead', attempts: 8 } })
    expect((await retry(job._id)).status).toBe(200)
    expect(await AutomationJob.findById(job._id)).toMatchObject({ status: 'queued', attempts: 0 })
    expect((await retry('nope')).status).toBe(400)
    expect((await get('/api/automation/jobs?status=stuck')).status).toBe(400)
  })
})
