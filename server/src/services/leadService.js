/*
 * Saving a website lead — MongoDB is the source of truth.
 *
 * 1. Work out what kind of lead it is: a Get Audit lead ("Find the reason"
 *    on the lead loss report) or a contact-page enquiry.
 * 2. Make sure it isn't a repeat of a request already saved (below).
 * 3. Save it with a new Lead ID and the status of each automation step.
 * 4. Queue its background work (audit leads: the PDF + email job).
 *    If queueing fails the lead is still saved; the failure is recorded on
 *    the lead and a retried request queues it again.
 *
 * Retries vs. real repeat enquiries:
 *  - Idempotency-Key header: the same key always returns the same lead.
 *  - Without a key: the same visitor (email + phone) sending the same thing
 *    (same form, same answers / message) within DUPLICATE_WINDOW_MINUTES
 *    is treated as a retry. The same person enquiring again later, or
 *    with different answers, is a new lead.
 */
import crypto from 'node:crypto'

import { env } from '../config/environment.js'
import { Lead } from '../models/Lead.js'
import { enqueue } from '../queues/automationQueue.js'
import { generateLeadId } from '../utils/generateLeadId.js'
import { logger } from '../utils/logger.js'
import { findReportUrl, parseAudit } from './auditService.js'

const isDuplicateKey = (err) => err?.code === 11000

export function leadKind(input) {
  const audit = input.report?.length > 0 || findReportUrl(input.reportUrl, input.message) || /^lead loss report/i.test(input.source ?? '')
  return audit ? 'audit' : 'contact'
}

// Everything that makes two submissions "the same thing", as a hash
function fingerprint(input, kind, audit) {
  const same = {
    kind,
    email: input.email.toLowerCase(),
    phone: input.phone.replace(/\D/g, ''),
    name: input.name.toLowerCase(),
    source: input.source || '',
    // An audit lead is the same when its answers are; a contact enquiry when its details are
    what:
      kind === 'audit'
        ? audit.query ?? input.message
        : [input.business, input.industry, input.budget, input.method, [...(input.needs ?? [])].sort().join('|'), input.message],
  }
  return crypto.createHash('sha256').update(JSON.stringify(same)).digest('hex')
}

function initialAutomation(kind, audit) {
  const sheetsStatus = kind === 'contact' ? 'not_required' : env.SHEETS_SYNC_ENABLED ? 'pending' : 'legacy'
  if (kind === 'contact') return { sheetsStatus, pdfStatus: 'not_required', emailStatus: 'not_required' }
  if (!audit.valid) return { sheetsStatus, pdfStatus: 'skipped', emailStatus: 'skipped', lastError: audit.invalidReason }
  return { sheetsStatus, pdfStatus: 'pending', emailStatus: 'pending' }
}

// Queue whatever this lead still needs. Safe to call again: a job that exists is left as it is.
export async function ensureJobs(lead) {
  const types = []
  if (lead.kind === 'audit' && lead.audit?.valid) types.push('audit-report')
  if (lead.automation?.sheetsStatus === 'pending') types.push('sheets-sync')
  if (!types.length) return []

  try {
    const results = await Promise.all(types.map((t) => enqueue(t, lead)))
    if (lead.automation?.lastError?.startsWith('Could not queue')) {
      await Lead.updateOne({ _id: lead._id }, { $unset: { 'automation.lastError': 1 }, $set: { 'automation.updatedAt': new Date() } })
    }
    return results.map((r) => r.job)
  } catch (err) {
    logger.error('Could not queue automation jobs', { leadId: lead.leadId, err })
    await Lead.updateOne(
      { _id: lead._id },
      { $set: { 'automation.lastError': `Could not queue automation: ${err.message}`, 'automation.updatedAt': new Date() } },
    ).catch(() => {})
    return []
  }
}

async function findDuplicate({ idempotencyKey, fp, now, windowMs }) {
  if (idempotencyKey) {
    const byKey = await Lead.findOne({ idempotencyKey })
    if (byKey) return byKey
  }
  const bucket = Math.floor(now / windowMs)
  return Lead.findOne({
    dedupeKey: { $in: [`${fp}:${bucket}`, `${fp}:${bucket - 1}`] },
    receivedAt: { $gte: new Date(now - windowMs) },
  })
}

/*
 * input: the cleaned body (middleware/validation.js)
 * → { lead, duplicate }
 */
export async function createLead(input, { idempotencyKey, now = Date.now() } = {}) {
  const kind = leadKind(input)
  const audit = kind === 'audit' ? parseAudit({ message: input.message, reportUrl: input.reportUrl }) : null
  const windowMs = env.DUPLICATE_WINDOW_MINUTES * 60 * 1000
  const fp = fingerprint(input, kind, audit)

  const existing = await findDuplicate({ idempotencyKey, fp, now, windowMs })
  if (existing) {
    await ensureJobs(existing)
    return { lead: existing, duplicate: true }
  }

  const doc = {
    leadId: await generateLeadId(),
    kind,
    name: input.name,
    email: input.email,
    emailNormalized: input.email.toLowerCase(),
    phone: input.phone,
    phoneDigits: input.phone.replace(/\D/g, ''),
    business: input.business || undefined,
    industry: input.industry || undefined,
    needs: input.needs?.length ? input.needs : undefined,
    budget: input.budget || undefined,
    contactMethod: input.method || undefined,
    message: input.message || undefined,
    source: input.source || 'contact form',
    reportSections: input.report?.length ? input.report : undefined,
    audit: audit ?? undefined,
    extraFields: input.extraFields,
    submittedAt: input.submittedAt ?? new Date(now),
    receivedAt: new Date(now),
    request: input.request,
    idempotencyKey: idempotencyKey || undefined,
    dedupeKey: `${fp}:${Math.floor(now / windowMs)}`,
    automation: { ...initialAutomation(kind, audit ?? {}), updatedAt: new Date(now) },
  }

  let lead
  try {
    lead = await Lead.create(doc)
  } catch (err) {
    // Two copies of the same request arrived together: the other one won
    if (!isDuplicateKey(err)) throw err
    const winner = await findDuplicate({ idempotencyKey, fp, now, windowMs })
    if (!winner) throw err
    await ensureJobs(winner)
    return { lead: winner, duplicate: true }
  }

  logger.info('Lead saved', { leadId: lead.leadId, kind, auditValid: audit?.valid, email: lead.email })
  await ensureJobs(lead)
  return { lead, duplicate: false }
}
