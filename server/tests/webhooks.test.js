// Phase 5 — Resend webhooks: signature checks, event history, email status (requests signed with svix, as Resend signs them)
import crypto from 'node:crypto'
import fs from 'node:fs'
import request from 'supertest'
import { Webhook } from 'svix'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../src/app.js'
import { env } from '../src/config/environment.js'
import { EmailEvent, EmailLog, Lead } from '../src/models/index.js'
import { sendAuditEmail } from '../src/services/emailService.js'
import { storageRoot } from '../src/services/storageService.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { fakeHttp, RESEND } from './helpers/fakeHttp.js'
import { auditBody, auth } from './helpers/fixtures.js'

const app = createApp()
const SECRET = `whsec_${Buffer.from('webhook-test-secret-0123456789ab').toString('base64')}`
const saved = { ...env }

// A webhook request exactly as Resend sends it: raw JSON body + svix headers
function signed(payload, { id = `msg_${crypto.randomUUID()}`, at = new Date(), secret = SECRET } = {}) {
  const body = JSON.stringify(payload)
  const headers = {
    'svix-id': id,
    'svix-timestamp': String(Math.floor(at.getTime() / 1000)),
    'svix-signature': new Webhook(secret).sign(id, at, body),
    'content-type': 'application/json',
  }
  return { body, headers, id }
}
const post = ({ body, headers }) => request(app).post('/api/webhooks/resend').set(headers).send(body)
const event = (type, emailId, data = {}, createdAt = new Date().toISOString()) => ({
  type,
  created_at: createdAt,
  data: { email_id: emailId, created_at: createdAt, from: 'AXAMP <business@axamp.com>', to: ['navdeep@example.com'], subject: 'S', tags: { lead_id: 'AXL-000001', template: 'audit-report' }, ...data },
})
const deliver = (type, emailId, data, createdAt) => post(signed(event(type, emailId, data, createdAt)))

// A lead whose report email Resend accepted (as message id `id`)
async function sentLead(id = 're_msg_1', body = auditBody()) {
  fakeHttp({ [RESEND]: [{ body: { id } }] })
  const res = await request(app).post('/api/leads').set(auth).send(body)
  const lead = await Lead.findOne({ leadId: res.body.data.leadId })
  const { emailLog } = await sendAuditEmail(lead)
  vi.unstubAllGlobals()
  return { lead, emailLog }
}
const logOf = (id) => EmailLog.findOne({ providerMessageId: id })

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

describe('signature check', () => {
  it('refuses everything while no signing secret is set', async () => {
    env.RESEND_WEBHOOK_SECRET = undefined
    const res = await post(signed(event('email.delivered', 're_x')))
    expect(res.status).toBe(503)
  })

  it('refuses a missing, wrong, tampered or replayed signature', async () => {
    const { lead } = await sentLead()
    const good = signed(event('email.delivered', 're_msg_1'))

    expect((await request(app).post('/api/webhooks/resend').set('content-type', 'application/json').send(good.body)).status).toBe(401)
    expect((await post(signed(event('email.delivered', 're_msg_1'), { secret: `whsec_${Buffer.from('another-secret-another-secret-12').toString('base64')}` }))).status).toBe(401)
    expect((await post({ ...good, body: good.body.replace('email.delivered', 'email.bounced') })).status).toBe(401)
    expect((await post(signed(event('email.delivered', 're_msg_1'), { at: new Date(Date.now() - 10 * 60_000) }))).status).toBe(401)
    // None of them changed anything
    expect(await EmailEvent.countDocuments()).toBe(0)
    expect((await logOf('re_msg_1')).status).toBe('sent')
    expect((await Lead.findById(lead._id)).automation.emailDelivery).toBe('sent')

    const ok = await post(good)
    expect(ok.status).toBe(200)
    expect(ok.body.data.result).toBe('applied')
  })
})

describe('email events', () => {
  it('records a delivery against the right email and lead', async () => {
    const { lead, emailLog } = await sentLead()
    const at = '2026-12-08T10:00:05.000Z'
    expect((await deliver('email.delivered', 're_msg_1', {}, at)).status).toBe(200)

    const log = await logOf('re_msg_1')
    expect(log).toMatchObject({ status: 'delivered' })
    expect(log.deliveredAt.toISOString()).toBe(at)
    const ev = await EmailEvent.findOne()
    expect(ev).toMatchObject({ type: 'email.delivered', providerMessageId: 're_msg_1', leadId: lead.leadId })
    expect(ev.emailLog.equals(emailLog._id)).toBe(true)
    expect(ev.lead.equals(lead._id)).toBe(true)
    expect(ev.occurredAt.toISOString()).toBe(at)
    expect(ev.processedAt).toBeInstanceOf(Date)
    expect((await Lead.findById(lead._id)).automation).toMatchObject({ emailStatus: 'completed', emailDelivery: 'delivered' })
  })

  it('applies a repeated event once, even when both copies arrive together', async () => {
    await sentLead()
    const copy = signed(event('email.opened', 're_msg_1'))
    const results = await Promise.all([post(copy), post(copy), post(copy)])
    expect(results.map((r) => r.status)).toEqual([200, 200, 200])
    expect(results.map((r) => r.body.data.result).sort()).toEqual(['applied', 'duplicate', 'duplicate'])
    expect(await EmailEvent.countDocuments()).toBe(1)
    expect((await logOf('re_msg_1')).openCount).toBe(1)
    expect((await post(copy)).body.data.result).toBe('duplicate')
  })

  it('only moves the status forwards when events arrive out of order', async () => {
    await sentLead()
    await deliver('email.clicked', 're_msg_1', { click: { link: 'https://wa.me/918826088011', timestamp: '2026-12-08T10:05:00.000Z', ipAddress: '203.0.113.9', userAgent: 'Mail' } })
    await deliver('email.opened', 're_msg_1', {}, '2026-12-08T10:04:00.000Z')
    await deliver('email.delivered', 're_msg_1', {}, '2026-12-08T10:00:00.000Z')
    await deliver('email.delivery_delayed', 're_msg_1')
    await deliver('email.sent', 're_msg_1')

    const log = await logOf('re_msg_1')
    expect(log.status).toBe('clicked')
    expect(log).toMatchObject({ openCount: 1, clickCount: 1 })
    expect(log.deliveredAt.toISOString()).toBe('2026-12-08T10:00:00.000Z')
    expect(log.firstClickedAt.toISOString()).toBe('2026-12-08T10:05:00.000Z')
    expect(await EmailEvent.countDocuments()).toBe(5) // every event is kept as history

    // The clicked link is kept, the reader's IP address is not
    const click = await EmailEvent.findOne({ type: 'email.clicked' })
    expect(click.data.click).toEqual({ link: 'https://wa.me/918826088011', timestamp: '2026-12-08T10:05:00.000Z', userAgent: 'Mail' })
    expect(JSON.stringify(click.data)).not.toContain('203.0.113.9')
  })

  it('counts every open and keeps the first', async () => {
    await sentLead()
    await deliver('email.opened', 're_msg_1', {}, '2026-12-08T11:00:00.000Z')
    await deliver('email.opened', 're_msg_1', {}, '2026-12-08T09:00:00.000Z')
    await deliver('email.opened', 're_msg_1', {}, '2026-12-08T12:00:00.000Z')
    const log = await logOf('re_msg_1')
    expect(log.openCount).toBe(3)
    expect(log.firstOpenedAt.toISOString()).toBe('2026-12-08T09:00:00.000Z')
    expect(log.lastEventAt.toISOString()).toBe('2026-12-08T12:00:00.000Z')
  })

  it('a bounce wins, fails the email step, and stops future emails to that address', async () => {
    const { lead } = await sentLead()
    await deliver('email.delivered', 're_msg_1')
    await deliver('email.bounced', 're_msg_1', { bounce: { type: 'Permanent', subType: 'General', message: 'Mailbox does not exist' } })
    await deliver('email.opened', 're_msg_1') // late, out of order

    const log = await logOf('re_msg_1')
    expect(log).toMatchObject({ status: 'bounced', errorKind: 'permanent', error: 'Resend: Permanent · General · Mailbox does not exist' })
    expect(log.bouncedAt).toBeInstanceOf(Date)
    const l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ emailStatus: 'failed', emailDelivery: 'bounced' })
    expect(l.automation.lastError).toBe('The email bounced: Permanent · General · Mailbox does not exist')

    // The same address enquiring again is not emailed
    const fetch = fakeHttp({ [RESEND]: [{ body: { id: 're_msg_2' } }] })[RESEND]
    const res = await request(app).post('/api/leads').set(auth).send({ ...auditBody(), phone: '9123456789' })
    const again = await Lead.findOne({ leadId: res.body.data.leadId })
    expect((await sendAuditEmail(again)).emailLog.status).toBe('suppressed')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('a spam complaint is recorded without calling the email undelivered', async () => {
    const { lead } = await sentLead()
    await deliver('email.delivered', 're_msg_1')
    await deliver('email.complained', 're_msg_1')
    expect((await logOf('re_msg_1')).status).toBe('complained')
    const l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ emailStatus: 'completed', emailDelivery: 'complained' })
    expect(l.automation.lastError).toMatch(/marked the email as spam/)
  })

  it('a send that failed after Resend accepted it fails the email step', async () => {
    const { lead } = await sentLead()
    await deliver('email.failed', 're_msg_1', { failed: { reason: 'reached_daily_quota' } })
    expect(await logOf('re_msg_1')).toMatchObject({ status: 'failed', error: 'Resend: reached_daily_quota' })
    expect((await Lead.findById(lead._id)).automation).toMatchObject({ emailStatus: 'failed', emailDelivery: 'failed', lastError: 'The email failed to send: reached_daily_quota' })
  })

  it('events for an older email do not change what the lead shows for the newest one', async () => {
    const { lead } = await sentLead('re_old')
    fakeHttp({ [RESEND]: [{ body: { id: 're_new' } }] })
    await sendAuditEmail(lead, { force: true })
    await deliver('email.delivered', 're_new')
    await deliver('email.bounced', 're_old', { bounce: { type: 'Permanent' } })
    expect((await logOf('re_old')).status).toBe('bounced')
    expect((await Lead.findById(lead._id)).automation).toMatchObject({ emailStatus: 'completed', emailDelivery: 'delivered' })
  })

  it('ignores emails this system did not send, and other event types', async () => {
    await sentLead()
    const other = await deliver('email.delivered', 're_from_the_website_mailer', { tags: {} })
    expect(other.status).toBe(200)
    expect(other.body.data.result).toBe('ignored')
    expect((await deliver('domain.updated', 're_msg_1')).body.data.result).toBe('ignored')
    expect((await deliver('email.received', 're_msg_1')).body.data.result).toBe('ignored')
    expect(await EmailEvent.countDocuments()).toBe(0)
  })

  it('asks Resend to retry an event for one of our emails that is not recorded yet', async () => {
    const { lead } = await sentLead()
    const early = await deliver('email.sent', 're_not_saved_yet', { tags: { lead_id: lead.leadId } })
    expect(early.status).toBe(503)
    expect(await EmailEvent.countDocuments()).toBe(0)
  })

  it('stores scheduled events as history without changing the status', async () => {
    await sentLead()
    expect((await deliver('email.scheduled', 're_msg_1')).body.data.result).toBe('applied')
    expect((await logOf('re_msg_1')).status).toBe('sent')
  })

  it('refuses a signed body that is not JSON', async () => {
    const id = 'msg_bad_json'
    const at = new Date()
    const body = 'not json'
    const res = await post({ body, headers: { 'svix-id': id, 'svix-timestamp': String(Math.floor(at / 1000)), 'svix-signature': new Webhook(SECRET).sign(id, at, body), 'content-type': 'application/json' } })
    expect(res.status).toBe(400)
  })
})
