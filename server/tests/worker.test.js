// Phase 4 — the background worker and the MongoDB queue (fake Resend and Google Sheet: nothing leaves the machine)
import fs from 'node:fs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../src/app.js'
import { env } from '../src/config/environment.js'
import { AutomationJob, EmailLog, GeneratedReport, Lead } from '../src/models/index.js'
import { claimNext, enqueue, failJob, queueSummary, recoverStale, requeue, retryDelayMs } from '../src/queues/automationQueue.js'
import { setRenderer } from '../src/services/pdfService.js'
import { sheetColumns, sheetTime } from '../src/services/sheetsService.js'
import { storageRoot } from '../src/services/storageService.js'
import { runWorker } from '../src/worker/worker.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'
import { bodyOf, fakeHttp, headersOf, RESEND, SHEET_URL } from './helpers/fakeHttp.js'
import { auditBody, auth, contactBody } from './helpers/fixtures.js'

const app = createApp()
const saved = { ...env }

const newLead = async (body = auditBody()) => {
  const res = await request(app).post('/api/leads').set(auth).send(body)
  expect(res.status).toBe(201)
  return Lead.findOne({ leadId: res.body.data.leadId })
}
const jobFor = (lead, type = 'audit-report') => AutomationJob.findOne({ leadId: lead.leadId, type })
const makeDue = () => AutomationJob.updateMany({ status: 'queued' }, { $set: { runAt: new Date(Date.now() - 1000) } })
const once = (opts) => runWorker({ once: true, workerId: 'test-worker', ...opts })

beforeAll(startDb)
afterAll(async () => {
  await stopDb()
  fs.rmSync(storageRoot(), { recursive: true, force: true })
})
beforeEach(async () => {
  await clearDb()
  Object.assign(env, saved, { EMAIL_MODE: 'live' })
})
afterEach(() => {
  Object.assign(env, saved)
  setRenderer(null)
  vi.unstubAllGlobals()
})

/* ── The queue ───────────────────────────────────────────────────────── */

describe('queue', () => {
  it('doubles the wait between retries, up to the maximum, with a little spread', () => {
    const mid = () => 0.5 // no spread
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((a) => retryDelayMs(a, mid) / 60_000)).toEqual([2, 4, 8, 16, 32, 64, 120, 120])
    expect(retryDelayMs(1, () => 0)).toBe(108_000)
    expect(retryDelayMs(1, () => 1)).toBe(132_000)
  })

  it('gives each job to one worker only, oldest first, and not before it is due', async () => {
    env.EMAIL_MODE = 'off'
    const a = await newLead()
    const b = await newLead({ ...auditBody(), email: 'second@example.com' })
    await AutomationJob.updateOne({ leadId: b.leadId }, { $set: { runAt: new Date(Date.now() + 60_000) } })

    const claims = await Promise.all([claimNext('w1'), claimNext('w2'), claimNext('w3')])
    const got = claims.filter(Boolean)
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ leadId: a.leadId, status: 'processing', attempts: 1 })
    expect(['w1', 'w2', 'w3']).toContain(got[0].lockedBy)
  })

  it('ignores a worker whose lock was taken over', async () => {
    env.EMAIL_MODE = 'off'
    await newLead()
    const job = await claimNext('slow-worker')
    await AutomationJob.updateOne({ _id: job._id }, { $set: { lockedBy: 'another-worker' } })
    expect((await failJob(job, 'slow-worker', new Error('x'), { retryable: true })).saved).toBe(false)
    expect((await AutomationJob.findById(job._id)).status).toBe('processing')
  })

  it('summarises the queue without customer details, and requeues failed jobs', async () => {
    env.EMAIL_MODE = 'off'
    const lead = await newLead()
    await AutomationJob.updateOne({ leadId: lead.leadId }, { $set: { status: 'dead', attempts: 8, lastError: 'Email: Resend down' } })
    const s = await queueSummary()
    expect(s.counts['audit-report']).toMatchObject({ queued: 0, dead: 1 })
    expect(s.recentProblems[0]).toMatchObject({ leadId: lead.leadId, status: 'dead', lastError: 'Email: Resend down' })
    expect(JSON.stringify(s)).not.toMatch(/navdeep|9876543210/i)

    expect(await requeue({ leadId: lead.leadId })).toBe(1)
    expect(await jobFor(lead)).toMatchObject({ status: 'queued', attempts: 0 })
    expect((await jobFor(lead)).history.at(-1).event).toBe('requeued')
  })
})

/* ── The whole path: form → queue → worker → PDF + email + Sheet ─────── */

describe('worker', () => {
  it('answers the form at once, then makes the PDF, emails it and adds the Sheet row in the background', async () => {
    Object.assign(env, { SHEETS_SYNC_ENABLED: true, GOOGLE_SHEETS_WEB_APP_URL: SHEET_URL, GOOGLE_SHEETS_SECRET: 'sheet-secret' })
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_worker_1' } }], [SHEET_URL]: [{ body: { ok: true } }] })

    const lead = await newLead()
    // The form's request did no slow work: nothing was sent, no PDF yet, two jobs waiting
    expect(http[RESEND]).not.toHaveBeenCalled()
    expect(http[SHEET_URL]).not.toHaveBeenCalled()
    expect(await GeneratedReport.countDocuments()).toBe(0)
    expect(await AutomationJob.find({ leadId: lead.leadId }).distinct('status')).toEqual(['queued'])
    expect(lead.automation).toMatchObject({ pdfStatus: 'pending', emailStatus: 'pending', sheetsStatus: 'pending' })

    const stats = await once()
    expect(stats).toMatchObject({ processed: 2, completed: 2, retry: 0, failed: 0 })

    const after = await Lead.findById(lead._id)
    expect(after.automation).toMatchObject({ pdfStatus: 'completed', emailStatus: 'completed', sheetsStatus: 'completed' })
    expect(after.automation.lastError).toBeUndefined()
    expect(await EmailLog.findOne({ lead: lead._id })).toMatchObject({ status: 'sent', providerMessageId: 're_worker_1' })
    const job = await jobFor(lead)
    expect(job).toMatchObject({ status: 'completed', attempts: 1 })
    expect(job.history.map((h) => h.event)).toEqual(['queued', 'started', 'completed'])
    expect(job.history.at(-1).message).toBe('PDF ready; email sent (re_worker_1)')

    // The Sheet row is the one contact.php writes, column for column
    const sent = bodyOf(http[SHEET_URL])
    expect(sent.secret).toBe('sheet-secret')
    expect(sent.columns).toEqual([
      ['Submitted at', sheetTime(lead.submittedAt)],
      ['Name', 'Navdeep Thakral'],
      ['Email', 'navdeep@example.com'],
      ['Mobile', '9876543210'],
      ['I am', 'Channel Partner'],
      ['Project type', 'Commercial'],
      ['Ticket size', '₹2Cr'],
      ['Preferred platform', 'Meta Ads'],
      ['Leads needed', '20 leads per day (600 a month)'],
      ['Out of 100 leads, how many didn’t pick up your first call?', '30 leads\nLeads remaining: 70 out of 100'],
      ['Message', lead.message],
      ['Source', 'Lead loss report — Find the reason'],
    ])

    // Nothing left to do: a second run does nothing and sends nothing
    expect(await once()).toMatchObject({ processed: 0 })
    expect(http[RESEND]).toHaveBeenCalledTimes(1)
    expect(http[SHEET_URL]).toHaveBeenCalledTimes(1)
  })

  it('with email off, makes the PDF and leaves the email for later', async () => {
    env.EMAIL_MODE = 'off'
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_x' } }] })
    const lead = await newLead()
    expect(await once()).toMatchObject({ completed: 1 })
    expect(http[RESEND]).not.toHaveBeenCalled()
    const after = await Lead.findById(lead._id)
    expect(after.automation).toMatchObject({ pdfStatus: 'completed', emailStatus: 'skipped' })
    expect(after.automation.lastError).toMatch(/EMAIL_MODE=off/)
    expect((await jobFor(lead)).history.at(-1).message).toBe('PDF ready; email off (EMAIL_MODE=off)')
  })

  it('in test mode, sends only to the test inbox', async () => {
    env.EMAIL_MODE = 'test'
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_t' } }] })
    await newLead()
    await once()
    expect(bodyOf(http[RESEND]).to).toEqual(['qa-inbox@example.com'])
    expect(bodyOf(http[RESEND]).bcc).toBeUndefined()
  })

  it('retries a temporary email failure later, with the same idempotency key, and never twice', async () => {
    const http = fakeHttp({ [RESEND]: [{ status: 503, body: { message: 'unavailable' } }, { body: { id: 're_ok' } }] })
    const lead = await newLead()

    const before = Date.now()
    expect(await once()).toMatchObject({ processed: 1, retry: 1 })
    let job = await jobFor(lead)
    expect(job).toMatchObject({ status: 'queued', attempts: 1 })
    const wait = job.runAt - before
    expect(wait).toBeGreaterThan(100_000) // ~2 minutes
    expect(wait).toBeLessThan(140_000)
    expect(job.history.at(-1)).toMatchObject({ event: 'retry', message: expect.stringMatching(/retry 2 of 8/) })
    let l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ pdfStatus: 'completed', emailStatus: 'pending' })
    expect(l.automation.lastError).toMatch(/retrying at .* \(attempt 2 of 8\)/)

    // Not due yet: the next cron run leaves it alone
    expect(await once()).toMatchObject({ processed: 0 })

    await makeDue()
    expect(await once()).toMatchObject({ completed: 1 })
    job = await jobFor(lead)
    expect(job).toMatchObject({ status: 'completed', attempts: 2 })
    expect(headersOf(http[RESEND], 1)['Idempotency-Key']).toBe(headersOf(http[RESEND], 0)['Idempotency-Key'])
    l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ emailStatus: 'completed' })
    expect(l.automation.lastError).toBeUndefined()
    expect(await GeneratedReport.countDocuments({ lead: lead._id })).toBe(1) // the PDF was made once
  })

  it('does not retry a permanent failure', async () => {
    const http = fakeHttp({ [RESEND]: [{ status: 422, body: { name: 'validation_error', message: 'Invalid `to` field' } }] })
    const lead = await newLead()
    expect(await once()).toMatchObject({ failed: 1 })
    expect(await jobFor(lead)).toMatchObject({ status: 'failed', lastError: expect.stringMatching(/Invalid `to` field/) })
    const l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ pdfStatus: 'completed', emailStatus: 'failed' })
    await makeDue()
    await once()
    expect(http[RESEND]).toHaveBeenCalledTimes(1)
  })

  it('gives up after the last attempt and says so on the lead', async () => {
    fakeHttp({ [RESEND]: [new TypeError('fetch failed')] })
    const lead = await newLead()
    await AutomationJob.updateOne({ leadId: lead.leadId }, { $set: { maxAttempts: 2 } })
    expect(await once()).toMatchObject({ retry: 1 })
    await makeDue()
    expect(await once()).toMatchObject({ dead: 1 })
    expect(await jobFor(lead)).toMatchObject({ status: 'dead', attempts: 2 })
    const l = await Lead.findById(lead._id)
    expect(l.automation.emailStatus).toBe('failed')
    expect(l.automation.lastError).toMatch(/gave up after 2 attempts/)
  })

  it('retries a PDF that failed to render, and marks the PDF step, not the email', async () => {
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_1' } }] })
    setRenderer(async () => {
      throw new Error('out of memory')
    })
    const lead = await newLead()
    expect(await once()).toMatchObject({ retry: 1 })
    const l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ pdfStatus: 'pending', emailStatus: 'pending' })
    expect(l.automation.lastError).toMatch(/^PDF: out of memory — retrying at/)
    expect(http[RESEND]).not.toHaveBeenCalled()

    setRenderer(null)
    await makeDue()
    expect(await once()).toMatchObject({ completed: 1 })
    expect((await Lead.findById(lead._id)).automation).toMatchObject({ pdfStatus: 'completed', emailStatus: 'completed' })
  })

  it('retries the Google Sheet when Google fails, without touching the email', async () => {
    Object.assign(env, { SHEETS_SYNC_ENABLED: true, GOOGLE_SHEETS_WEB_APP_URL: SHEET_URL, GOOGLE_SHEETS_SECRET: 's' })
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_1' } }], [SHEET_URL]: [{ body: { ok: false, error: 'unauthorized' } }, { body: { ok: true } }] })
    const lead = await newLead()
    expect(await once()).toMatchObject({ completed: 1, retry: 1 })
    let l = await Lead.findById(lead._id)
    expect(l.automation).toMatchObject({ emailStatus: 'completed', sheetsStatus: 'pending' })
    expect((await jobFor(lead, 'sheets-sync')).lastError).toMatch(/Apps Script \(200\): unauthorized/)

    await makeDue()
    expect(await once()).toMatchObject({ completed: 1 })
    l = await Lead.findById(lead._id)
    expect(l.automation.sheetsStatus).toBe('completed')
    expect(http[RESEND]).toHaveBeenCalledTimes(1)
    expect(http[SHEET_URL]).toHaveBeenCalledTimes(2)
  })

  it('makes no jobs for contact enquiries, and no Sheet job while contact.php still writes the row', async () => {
    const contact = await newLead(contactBody())
    expect(await AutomationJob.countDocuments({ leadId: contact.leadId })).toBe(0)
    const audit = await newLead()
    expect(audit.automation.sheetsStatus).toBe('legacy')
    expect(await AutomationJob.find({ leadId: audit.leadId }).distinct('type')).toEqual(['audit-report'])
  })

  it('switching from test to live later does not email customers whose leads were handled in test mode', async () => {
    env.EMAIL_MODE = 'test'
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_t' } }] })
    const lead = await newLead()
    await once()
    expect(http[RESEND]).toHaveBeenCalledTimes(1)

    env.EMAIL_MODE = 'live'
    expect(await once()).toMatchObject({ processed: 0 })
    expect(http[RESEND]).toHaveBeenCalledTimes(1)
    expect(await EmailLog.countDocuments({ leadId: lead.leadId })).toBe(1)
    expect(JSON.stringify(http[RESEND].mock.calls)).not.toContain('navdeep@example.com')
  })

  it('a contact enquiry that mentions an audit or links to the site never gets a PDF or an email', async () => {
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_x' } }] })
    const contact = await newLead({ ...contactBody(), message: 'Please send me a lead leakage audit report. I saw https://axamp.com/build-package and https://axamp.com/contact?who=developer' })
    expect(contact.kind).toBe('contact')
    expect(contact.automation).toMatchObject({ pdfStatus: 'not_required', emailStatus: 'not_required' })
    expect(await once()).toMatchObject({ processed: 0 })
    expect(await GeneratedReport.countDocuments()).toBe(0)
    expect(await EmailLog.countDocuments()).toBe(0)
    expect(http[RESEND]).not.toHaveBeenCalled()
  })

  it('an audit lead with a missing or unknown answer is saved, but gets no job, PDF or email', async () => {
    const http = fakeHttp({ [RESEND]: [{ body: { id: 're_x' } }] })
    const lead = await newLead(auditBody('who=developer&project=castle&ticket=1cr&platform=meta&leads=20&funnel=30-14-11-30-11'))
    expect(lead.kind).toBe('audit')
    expect(lead.automation).toMatchObject({ pdfStatus: 'skipped', emailStatus: 'skipped' })
    expect(await AutomationJob.countDocuments()).toBe(0)
    expect(await once()).toMatchObject({ processed: 0 })
    expect(await GeneratedReport.countDocuments()).toBe(0)
    expect(http[RESEND]).not.toHaveBeenCalled()
  })

  /* Crashes and stopping */

  it('takes over a job left by a worker that died, once its lock expires', async () => {
    fakeHttp({ [RESEND]: [{ body: { id: 're_1' } }] })
    const lead = await newLead()
    const job = await claimNext('crashed-worker')
    // Lock still fresh: left alone
    expect(await once()).toMatchObject({ processed: 0, recovered: 0 })
    await AutomationJob.updateOne({ _id: job._id }, { $set: { lockedAt: new Date(Date.now() - 11 * 60_000) } })

    expect(await once()).toMatchObject({ recovered: 1, completed: 1 })
    const after = await AutomationJob.findById(job._id)
    expect(after).toMatchObject({ status: 'completed', attempts: 2 })
    expect(after.history.map((h) => h.event)).toEqual(['queued', 'started', 'recovered', 'started', 'completed'])
  })

  it('marks a job dead when the worker died on its last attempt', async () => {
    env.EMAIL_MODE = 'off'
    const lead = await newLead()
    const job = await claimNext('crashed-worker')
    await AutomationJob.updateOne({ _id: job._id }, { $set: { maxAttempts: 1, lockedAt: new Date(Date.now() - 11 * 60_000) } })
    const changed = await recoverStale()
    expect(changed.map((c) => c.status)).toEqual(['dead'])
    expect(await AutomationJob.findById(job._id)).toMatchObject({ status: 'dead' })
    // The worker also records it on the lead
    await AutomationJob.updateOne({ _id: job._id }, { $set: { status: 'processing', lockedAt: new Date(Date.now() - 11 * 60_000) } })
    expect(await once()).toMatchObject({ recovered: 1, processed: 0 })
    expect((await Lead.findById(lead._id)).automation).toMatchObject({ pdfStatus: 'failed', lastError: expect.stringMatching(/stopped during the last attempt/) })
  })

  it('on stop, finishes the job in hand and takes no new one', async () => {
    env.EMAIL_MODE = 'off'
    await newLead()
    await newLead({ ...auditBody(), email: 'two@example.com' })
    const stop = new AbortController()
    const seen = []
    const handlers = {
      'audit-report': async (lead) => {
        seen.push(lead.leadId)
        stop.abort() // SIGTERM arrives mid-job
        await new Promise((r) => setTimeout(r, 20))
        return 'done'
      },
    }
    const stats = await runWorker({ signal: stop.signal, handlers, workerId: 'w' })
    expect(stats).toMatchObject({ processed: 1, completed: 1 })
    expect(seen).toHaveLength(1)
    expect(await AutomationJob.countDocuments({ status: 'completed' })).toBe(1)
    expect(await AutomationJob.countDocuments({ status: 'queued' })).toBe(1)
  })

  it('an always-on worker waits for work and stops promptly when idle', async () => {
    const stop = new AbortController()
    const run = runWorker({ pollMs: 60_000, signal: stop.signal, handlers: {}, workerId: 'w' })
    await new Promise((r) => setTimeout(r, 50))
    const t = Date.now()
    stop.abort()
    expect(await run).toMatchObject({ processed: 0 })
    expect(Date.now() - t).toBeLessThan(1000)
  })

  it('a cron run stops taking jobs when its time is up', async () => {
    env.EMAIL_MODE = 'off'
    for (const e of ['a@example.com', 'b@example.com', 'c@example.com']) await newLead({ ...auditBody(), email: e })
    const slow = { 'audit-report': () => new Promise((r) => setTimeout(() => r('done'), 80)) }
    expect(await once({ maxRunMs: 50, handlers: slow })).toMatchObject({ processed: 1 })
    expect(await AutomationJob.countDocuments({ status: 'queued' })).toBe(2)
  })

  it('fails a job whose lead is gone, and an unknown job type, without retrying', async () => {
    env.EMAIL_MODE = 'off'
    const lead = await newLead()
    await Lead.deleteOne({ _id: lead._id })
    expect(await once()).toMatchObject({ failed: 1 })
    expect(await jobFor(lead)).toMatchObject({ status: 'failed', lastError: 'The lead no longer exists' })

    const other = await newLead({ ...auditBody(), email: 'x@example.com' })
    expect(await once({ handlers: {} })).toMatchObject({ failed: 1 })
    expect(await jobFor(other)).toMatchObject({ status: 'failed', lastError: 'No handler for job type "audit-report"' })
  })

  it('a second enqueue of the same work is a no-op', async () => {
    env.EMAIL_MODE = 'off'
    const lead = await newLead()
    const again = await enqueue('audit-report', lead)
    expect(again.created).toBe(false)
    expect(await AutomationJob.countDocuments({ leadId: lead.leadId })).toBe(1)
  })
})

describe('Google Sheet row', () => {
  it('writes the time like contact.php does, in India time', () => {
    expect(sheetTime('2026-12-08T12:35:00Z')).toBe('8 Dec 2026, 6:05 pm')
    expect(sheetTime('2026-01-03T18:31:00Z')).toBe('4 Jan 2026, 12:01 am')
    expect(sheetTime('2026-06-30T06:30:00Z')).toBe('30 Jun 2026, 12:00 pm')
  })

  it('shows — for an empty answer and leaves out an empty note', () => {
    const cols = sheetColumns({ submittedAt: new Date(), name: 'A', email: 'a@b.co', phone: '1', source: 'S', reportSections: [{ rows: [['Q1', ''], ['Q2', 'yes', '']] }] })
    expect(cols.slice(4)).toEqual([['Q1', '—'], ['Q2', 'yes'], ['Message', ''], ['Source', 'S']])
  })
})
