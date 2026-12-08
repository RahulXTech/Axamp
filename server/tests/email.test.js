// Phase 3 — the report email through Resend (a fake Resend: tests never reach the internet)
import fs from 'node:fs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../src/app.js'
import { env } from '../src/config/environment.js'
import { classify, sendEmail } from '../src/email/resendClient.js'
import { auditEmailContext, renderEmail, templateForLead } from '../src/email/templateService.js'
import { EmailLog, GeneratedReport, Lead } from '../src/models/index.js'
import { buildAuditView } from '../src/pdf/viewModel.js'
import { EmailNotPossibleError, EmailSendError, sendAuditEmail } from '../src/services/emailService.js'
import { readFile, storageRoot } from '../src/services/storageService.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { auditBody, auth, contactBody, RISE_QUERY } from './helpers/fixtures.js'

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789abcdef01234567890' }

// A fake Resend: answers each call to api.resend.com with the next reply in the list (the last one repeats).
// Anything else goes to the guarded fetch from tests/setup.js. fn.mock.calls holds only Resend calls.
function fakeResend(...replies) {
  const guarded = globalThis.fetch
  const fn = vi.fn(async () => {
    const r = replies.length > 1 ? replies.shift() : replies[0]
    if (r instanceof Error) throw r
    return new Response(JSON.stringify(r.body ?? { id: `re_${fn.mock.calls.length}` }), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  })
  vi.stubGlobal('fetch', (input, init) => (String(input?.url ?? input).startsWith('https://api.resend.com/') ? fn(input, init) : guarded(input, init)))
  return fn
}
const sent = (fn, i = 0) => ({ url: fn.mock.calls[i][0], headers: fn.mock.calls[i][1].headers, body: JSON.parse(fn.mock.calls[i][1].body) })

/* ── The template ────────────────────────────────────────────────────── */

const leadLike = (query = RISE_QUERY, name = 'Navdeep Thakral', category = 'channel-partner') => ({
  kind: 'audit',
  leadId: 'AXL-000001',
  name,
  audit: { valid: true, query, answers: { category: { id: category } } },
})
const render = (lead = leadLike()) => {
  const view = buildAuditView({ name: lead.name, leadId: lead.leadId, submittedAt: '2026-12-07T06:00:00Z', query: lead.audit.query })
  return renderEmail(templateForLead(lead), auditEmailContext(lead, view))
}

describe('email template', () => {
  it('personalises the subject and carries the same numbers as the PDF', () => {
    const e = render()
    expect(e.subject).toBe('Navdeep, your Lead Leakage Audit is ready')
    expect(e.template).toBe('audit-report')
    for (const part of [e.html, e.text]) {
      expect(part).toContain('Hello Navdeep,')
      expect(part).toContain('576')
      expect(part).toContain('₹10,36,800')
      expect(part).toContain('Commercial · ₹2Cr ticket · Meta Ads · 20 leads a day')
      expect(part).toContain('stage 1 (first call)')
      expect(part).toContain('stage 4 (went quiet after details)')
      expect(part).toContain('Navdeep_Thakral_LeadLeakageAudit_AXL-000001.pdf')
      expect(part).toContain('+91 88260 88011')
    }
    expect(e.text).toContain('Your biggest leaks are at')
  })

  it('offers the 15-minute meeting on WhatsApp, with the lead id', () => {
    const { html, text } = render()
    const url = text.match(/https:\/\/wa\.me\/\S+/)[0]
    expect(url.startsWith('https://wa.me/918826088011?text=')).toBe(true)
    expect(decodeURIComponent(url.split('text=')[1])).toBe("Hi AXAMP, I've read my Lead Leakage Audit (AXL-000001). I'd like to book the 15-minute meeting.")
    expect(html).toContain('Book your 15 minutes on WhatsApp')
  })

  it('changes the opening line with who the visitor is', () => {
    expect(render(leadLike(RISE_QUERY, 'A B', 'developer')).text).toContain('the leads for your commercial project are going')
    expect(render(leadLike(RISE_QUERY, 'A B', 'channel-partner')).text).toContain('the leads you work for commercial projects')
    expect(render(leadLike(RISE_QUERY, 'A B', 'other')).text).toContain('Here is where your leads are going')
    expect(render(leadLike(RISE_QUERY, 'A B', 'unknown-new-kind')).text).toContain('Here is where your leads are going')
  })

  it('reads well with one biggest gap and with no name', () => {
    const e = render(leadLike('who=developer&project=residential&ticket=10cr&platform=google&leads=100&funnel=40-15-11-24-7', ''))
    expect(e.subject).toBe('Your Lead Leakage Audit is ready')
    expect(e.text).toContain('Hello there,')
    expect(e.text).toContain('Your biggest leak is at stage 1 (first call), where 40 of every 100 leads drop out.')
  })

  it('escapes anything a visitor typed', () => {
    const { html, subject } = render(leadLike(RISE_QUERY, '<script>alert(1)</script> "Bob"'))
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(subject).not.toMatch(/[\r\n]/)
  })

  it('uses the inline logo and says why the email was sent', () => {
    const { html } = render()
    expect(html).toContain('src="cid:axamp-logo"')
    expect(html).toContain('alt="AXAMP"')
    expect(html).toContain('you requested a Lead Leakage Audit on axamp.com')
  })

  it('has no template for contact enquiries', () => {
    expect(templateForLead({ kind: 'contact' })).toBeNull()
  })
})

/* ── The Resend client ───────────────────────────────────────────────── */

describe('Resend client', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends the documented payload with an idempotency key', async () => {
    const fetch = fakeResend({ body: { id: 're_abc' } })
    const out = await sendEmail(
      { from: 'AXAMP <business@axamp.com>', to: ['a@example.com'], bcc: ['business@axamp.com'], replyTo: 'business@axamp.com', subject: 'S', html: '<p>h</p>', text: 't', attachments: [{ filename: 'r.pdf', content: Buffer.from('%PDF-1') }, { filename: 'l.png', content: Buffer.from('png'), contentId: 'axamp-logo' }], tags: [{ name: 'lead_id', value: 'AXL-000001' }] },
      { apiKey: 'k', idempotencyKey: 'audit-report:AXL-000001' },
    )
    expect(out.id).toBe('re_abc')
    const { url, headers, body } = sent(fetch)
    expect(url).toBe('https://api.resend.com/emails')
    expect(headers).toMatchObject({ Authorization: 'Bearer k', 'Idempotency-Key': 'audit-report:AXL-000001' })
    expect(body).toMatchObject({ from: 'AXAMP <business@axamp.com>', to: ['a@example.com'], bcc: ['business@axamp.com'], reply_to: 'business@axamp.com', subject: 'S', tags: [{ name: 'lead_id', value: 'AXL-000001' }] })
    expect(body.attachments[0]).toEqual({ filename: 'r.pdf', content: Buffer.from('%PDF-1').toString('base64') })
    expect(body.attachments[1]).toMatchObject({ filename: 'l.png', content_id: 'axamp-logo' })
  })

  it.each([
    [429, {}, 'temporary'],
    [500, {}, 'temporary'],
    [503, {}, 'temporary'],
    [401, {}, 'temporary'], // bad key: fix the setting, then retry
    [403, {}, 'temporary'], // domain not verified yet
    [409, { name: 'concurrent_idempotent_requests' }, 'temporary'],
    [409, { name: 'invalid_idempotent_request' }, 'permanent'],
    [422, {}, 'permanent'],
    [400, {}, 'permanent'],
  ])('treats HTTP %i %o as %s', (status, body, kind) => {
    expect(classify(status, body)).toBe(kind)
  })

  it('turns network errors and timeouts into temporary failures', async () => {
    fakeResend(new TypeError('fetch failed'))
    await expect(sendEmail({ from: 'a@b.co', to: ['c@d.co'], subject: 's', html: 'h', text: 't' }, { apiKey: 'k', idempotencyKey: 'x' })).rejects.toMatchObject({ kind: 'temporary' })
    fakeResend(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))
    await expect(sendEmail({ from: 'a@b.co', to: ['c@d.co'], subject: 's', html: 'h', text: 't' }, { apiKey: 'k', idempotencyKey: 'x' })).rejects.toMatchObject({ kind: 'temporary', message: /did not answer/ })
  })
})

/* ── Sending, with the database ──────────────────────────────────────── */

describe('sending the report email', () => {
  const app = createApp()
  const newLead = async (body = auditBody()) => {
    const res = await request(app).post('/api/leads').set(auth).send(body)
    expect(res.status).toBe(201)
    return Lead.findOne({ leadId: res.body.data.leadId })
  }

  beforeAll(startDb)
  afterAll(async () => {
    await stopDb()
    fs.rmSync(storageRoot(), { recursive: true, force: true })
  })
  beforeEach(async () => {
    await clearDb()
    env.EMAIL_MODE = 'live'
  })
  afterEach(() => {
    env.EMAIL_MODE = 'off'
    vi.unstubAllGlobals()
  })

  it('sends nothing while EMAIL_MODE is off', async () => {
    env.EMAIL_MODE = 'off'
    const lead = await newLead()
    await expect(sendAuditEmail(lead)).rejects.toMatchObject({ code: 'EMAIL_DISABLED' })
    expect(await EmailLog.countDocuments()).toBe(0)
  })

  it('emails the customer the PDF, from business@, with BCC and reply-to, and records it', async () => {
    const fetch = fakeResend({ body: { id: 're_live_1' } })
    const lead = await newLead()
    const { emailLog, duplicate } = await sendAuditEmail(lead)

    expect(duplicate).toBe(false)
    const { headers, body } = sent(fetch)
    expect(body).toMatchObject({ from: 'AXAMP <business@axamp.com>', to: ['navdeep@example.com'], bcc: ['business@axamp.com'], reply_to: 'business@axamp.com', subject: 'Navdeep, your Lead Leakage Audit is ready' })
    expect(headers['Idempotency-Key']).toBe(`audit-report:${lead.leadId}`)
    expect(body.tags).toEqual([{ name: 'lead_id', value: lead.leadId }, { name: 'template', value: 'audit-report' }])

    // The attachment is exactly the stored PDF
    const report = await GeneratedReport.findOne({ lead: lead._id })
    const pdf = body.attachments.find((a) => a.filename === report.fileName)
    expect(Buffer.from(pdf.content, 'base64').equals(await readFile(report.storage.key))).toBe(true)
    expect(body.attachments.find((a) => a.content_id === 'axamp-logo')).toBeTruthy()

    expect(emailLog).toMatchObject({ status: 'sent', providerMessageId: 're_live_1', to: 'navdeep@example.com', attempts: 1, template: 'audit-report', templateVersion: 'audit-report@1.0.0' })
    expect(emailLog.sentAt).toBeInstanceOf(Date)
    expect(emailLog.apiResponse).toMatchObject({ status: 200, body: { id: 're_live_1' } })
    expect(emailLog.attachments[0]).toMatchObject({ fileName: report.fileName })
    const after = await Lead.findById(lead._id)
    expect(after.automation).toMatchObject({ pdfStatus: 'completed', emailStatus: 'completed' })
  })

  it('never sends the same email twice — unless forced', async () => {
    const fetch = fakeResend({ body: { id: 're_1' } }, { body: { id: 're_2' } })
    const lead = await newLead()
    await sendAuditEmail(lead)
    const again = await sendAuditEmail(lead)
    expect(again.duplicate).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)

    const forced = await sendAuditEmail(lead, { force: true })
    expect(forced.duplicate).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(sent(fetch, 1).headers['Idempotency-Key']).toBe(`audit-report:${lead.leadId}:again-2`)
    expect(await EmailLog.countDocuments({ lead: lead._id })).toBe(2)
  })

  it('two sends at the same moment make one email', async () => {
    const fetch = fakeResend({ body: { id: 're_1' } })
    const lead = await newLead()
    const results = await Promise.allSettled([sendAuditEmail(lead), sendAuditEmail(lead)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((r) => r.status === 'rejected').reason).toMatchObject({ retryable: true })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await EmailLog.countDocuments()).toBe(1)
  })

  it('records a temporary failure and retries with the same key', async () => {
    const fetch = fakeResend({ status: 429, body: { name: 'rate_limit_exceeded', message: 'Too many requests' } }, { body: { id: 're_ok' } })
    const lead = await newLead()
    const err = await sendAuditEmail(lead).catch((e) => e)
    expect(err).toBeInstanceOf(EmailSendError)
    expect(err.retryable).toBe(true)
    const failed = await EmailLog.findOne({ lead: lead._id })
    expect(failed).toMatchObject({ status: 'failed', errorKind: 'temporary', attempts: 1 })
    expect(failed.apiResponse).toMatchObject({ status: 429 })
    expect((await Lead.findById(lead._id)).automation).toMatchObject({ emailStatus: 'failed', lastError: expect.stringMatching(/temporary/) })

    const { emailLog } = await sendAuditEmail(lead)
    expect(emailLog).toMatchObject({ status: 'sent', providerMessageId: 're_ok', attempts: 2 })
    expect(sent(fetch, 1).headers['Idempotency-Key']).toBe(sent(fetch, 0).headers['Idempotency-Key'])
    const after = await Lead.findById(lead._id)
    expect(after.automation.emailStatus).toBe('completed')
    expect(after.automation.lastError).toBeUndefined()
  })

  it('does not retry a permanent failure until forced', async () => {
    const fetch = fakeResend({ status: 422, body: { name: 'validation_error', message: 'Invalid `to` field' } }, { body: { id: 're_ok' } })
    const lead = await newLead()
    const err = await sendAuditEmail(lead).catch((e) => e)
    expect(err).toMatchObject({ retryable: false })
    expect(await EmailLog.findOne({ lead: lead._id })).toMatchObject({ status: 'failed', errorKind: 'permanent' })
    await expect(sendAuditEmail(lead)).rejects.toMatchObject({ code: 'EMAIL_FAILED_PERMANENTLY' })
    expect(fetch).toHaveBeenCalledTimes(1)
    await sendAuditEmail(lead, { force: true })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('in test mode, sends only to the test inbox: no customer, no BCC', async () => {
    env.EMAIL_MODE = 'test'
    const fetch = fakeResend({ body: { id: 're_test' } })
    const lead = await newLead()
    const { emailLog } = await sendAuditEmail(lead)
    const { headers, body } = sent(fetch)
    expect(body.to).toEqual(['qa-inbox@example.com'])
    expect(body.bcc).toBeUndefined()
    expect(body.subject).toBe(`[TEST for ${lead.leadId}] Navdeep, your Lead Leakage Audit is ready`)
    expect(JSON.stringify(body)).not.toContain('navdeep@example.com')
    expect(headers['Idempotency-Key']).toBe(`test:audit-report:${lead.leadId}`)
    expect(emailLog.to).toBe('qa-inbox@example.com')
  })

  it('does not email an address that bounced before', async () => {
    const fetch = fakeResend({ body: { id: 're_1' } })
    const first = await newLead()
    const { emailLog } = await sendAuditEmail(first)
    emailLog.status = 'bounced'
    await emailLog.save()

    const second = await newLead({ ...auditBody(), phone: '9123456789' }) // same email, a new lead
    const out = await sendAuditEmail(second)
    expect(out.emailLog.status).toBe('suppressed')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect((await Lead.findById(second._id)).automation.emailStatus).toBe('skipped')
  })

  it('does not email an address that complained (marked us as spam) before', async () => {
    const fetch = fakeResend({ body: { id: 're_1' } })
    const { emailLog } = await sendAuditEmail(await newLead())
    emailLog.status = 'complained'
    await emailLog.save()

    const second = await newLead({ ...auditBody(), phone: '9123456789' })
    expect((await sendAuditEmail(second)).emailLog.status).toBe('suppressed')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('in test mode, still attaches the real PDF', async () => {
    env.EMAIL_MODE = 'test'
    const fetch = fakeResend({ body: { id: 're_test' } })
    const lead = await newLead()
    await sendAuditEmail(lead)
    const [pdf] = sent(fetch).body.attachments
    expect(pdf.filename).toMatch(new RegExp(`${lead.leadId}\.pdf$`))
    expect(Buffer.from(pdf.content, 'base64').subarray(0, 5).toString()).toBe('%PDF-')
  })

  it('refuses contact enquiries and incomplete audits', async () => {
    const fetch = fakeResend({ body: { id: 're_1' } })
    await expect(sendAuditEmail(await newLead(contactBody()))).rejects.toBeInstanceOf(EmailNotPossibleError)
    await expect(sendAuditEmail(await newLead({ ...auditBody(), message: 'no link' }))).rejects.toBeInstanceOf(EmailNotPossibleError)
    expect(fetch).not.toHaveBeenCalled()
  })

  /* Admin API */

  it('previews the email for the admin only', async () => {
    const lead = await newLead()
    expect((await request(app).get(`/api/leads/${lead.leadId}/email/preview`)).status).toBe(401)
    expect((await request(app).get(`/api/leads/${lead.leadId}/email/preview`).set(auth)).status).toBe(401)
    const html = await request(app).get(`/api/leads/${lead.leadId}/email/preview`).set(ADMIN)
    expect(html.status).toBe(200)
    expect(html.headers['content-type']).toMatch(/text\/html/)
    expect(html.headers['cache-control']).toBe('private, no-store')
    expect(html.text).toContain('Hello Navdeep,')
    expect(html.text).toContain('data:image/png;base64,') // logo inlined for the browser
    const text = await request(app).get(`/api/leads/${lead.leadId}/email/preview?format=text`).set(ADMIN)
    expect(text.headers['content-type']).toMatch(/text\/plain/)
    expect(decodeURIComponent(text.headers['x-email-subject'])).toBe('Navdeep, your Lead Leakage Audit is ready')
  })

  it('sends from the admin API, and says when it was already sent', async () => {
    fakeResend({ body: { id: 're_api' } })
    const lead = await newLead()
    expect((await request(app).post(`/api/leads/${lead.leadId}/email`).set(auth)).status).toBe(401)

    const first = await request(app).post(`/api/leads/${lead.leadId}/email`).set(ADMIN)
    expect(first.status).toBe(201)
    expect(first.body.data).toMatchObject({ status: 'sent', providerMessageId: 're_api', duplicate: false, to: 'navdeep@example.com' })
    const again = await request(app).post(`/api/leads/${lead.leadId}/email`).set(ADMIN)
    expect(again.status).toBe(200)
    expect(again.body.data.duplicate).toBe(true)
  })

  it('answers clearly when email is off, not possible or failing', async () => {
    const lead = await newLead()
    env.EMAIL_MODE = 'off'
    const off = await request(app).post(`/api/leads/${lead.leadId}/email`).set(ADMIN)
    expect(off.status).toBe(409)
    expect(off.body.error.code).toBe('EMAIL_DISABLED')

    env.EMAIL_MODE = 'live'
    const contact = await newLead(contactBody())
    expect((await request(app).post(`/api/leads/${contact.leadId}/email`).set(ADMIN)).body.error.code).toBe('EMAIL_NOT_POSSIBLE')

    fakeResend({ status: 503, body: { message: 'unavailable' } })
    const down = await request(app).post(`/api/leads/${lead.leadId}/email`).set(ADMIN)
    expect(down.status).toBe(503)
    expect(down.body.error).toMatchObject({ code: 'EMAIL_SEND_FAILED', details: { retryable: true, status: 'failed', errorKind: 'temporary' } })
  })
})

describe('no real email in tests', () => {
  it('blocks the network entirely', async () => {
    await expect(fetch('https://api.resend.com/emails')).rejects.toThrow(/Network is disabled in tests/)
  })
})
