/*
 * What the admin APIs (and, later, a dashboard) read. Admin only (ADMIN_API_KEY).
 *
 * Filters, shared by the lead list and the stats:
 *   from, to      dates (YYYY-MM-DD = that day in India time, both days included) or ISO times;
 *                 when the lead arrived
 *   category      who the visitor is: developer, channel-partner, other
 *   kind          audit | contact
 *   leadId        AXL-000123
 *   pdfStatus     the PDF step:     pending, processing, completed, failed, skipped, not_required
 *   emailStep     the email step:   the same values
 *   emailStatus   how far the latest email got: queued, sent, delivered, opened, clicked,
 *                 bounced, complained, failed, suppressed …
 *   sheetsStatus  the Google Sheet step
 */
import { z } from 'zod'

import { AutomationJob } from '../models/AutomationJob.js'
import { EmailEvent } from '../models/EmailEvent.js'
import { EmailLog } from '../models/EmailLog.js'
import { GeneratedReport } from '../models/GeneratedReport.js'
import { Lead } from '../models/Lead.js'
import { EMAIL_STATUS, JOB_STATUS, JOB_TYPES, LEAD_KINDS, STEP_STATUS } from '../models/statuses.js'
import { ApiError } from '../utils/apiError.js'
import { OPEN_NOTE } from './webhookService.js'

/* ── Query checks ────────────────────────────────────────────────────── */

const DAY = /^\d{4}-\d{2}-\d{2}$/
// A date-only value is a whole day in India time (UTC+5:30, no daylight saving)
const dateParam = (endOfDay) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      const d = DAY.test(v) ? new Date(`${v}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`) : new Date(v)
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'Use a date like 2026-12-08 or an ISO time' })
        return z.NEVER
      }
      return d
    })

const filterFields = {
  from: dateParam(false).optional(),
  to: dateParam(true).optional(),
  category: z.string().trim().regex(/^[a-z-]{1,40}$/, 'Use a category id like channel-partner').optional(),
  kind: z.enum(LEAD_KINDS).optional(),
  leadId: z.string().trim().regex(/^AXL-\d{6,}$/, 'Use a Lead ID like AXL-000123').optional(),
  pdfStatus: z.enum(STEP_STATUS).optional(),
  emailStep: z.enum(STEP_STATUS).optional(),
  emailStatus: z.enum(EMAIL_STATUS).optional(),
  sheetsStatus: z.enum(STEP_STATUS).optional(),
}
const paging = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}

export const statsQuery = z.object(filterFields).strict()
export const leadListQuery = z.object({ ...filterFields, ...paging }).strict()
export const jobListQuery = z
  .object({
    status: z.enum(JOB_STATUS).optional(),
    type: z.enum(JOB_TYPES).optional(),
    leadId: filterFields.leadId,
    ...paging,
  })
  .strict()

export function parseQuery(schema, query) {
  const parsed = schema.safeParse(query)
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({ field: i.path.join('.') || i.keys?.join(', '), message: i.code === 'unrecognized_keys' ? `Unknown filter: ${i.keys.join(', ')}` : i.message }))
    throw new ApiError(400, 'INVALID_QUERY', 'Some filters are not valid', details)
  }
  if (parsed.data.from && parsed.data.to && parsed.data.from > parsed.data.to) throw new ApiError(400, 'INVALID_QUERY', '"from" is after "to"')
  return parsed.data
}

export function leadFilter(q) {
  const f = {}
  if (q.from || q.to) f.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) }
  if (q.category) f['audit.answers.category.id'] = q.category
  if (q.kind) f.kind = q.kind
  if (q.leadId) f.leadId = q.leadId
  if (q.pdfStatus) f['automation.pdfStatus'] = q.pdfStatus
  if (q.emailStep) f['automation.emailStatus'] = q.emailStep
  if (q.emailStatus) f['automation.emailDelivery'] = q.emailStatus
  if (q.sheetsStatus) f['automation.sheetsStatus'] = q.sheetsStatus
  return f
}

const page = (items, total, q) => ({ items, page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) })

/* ── Leads ───────────────────────────────────────────────────────────── */

const automationOf = (a = {}) => ({
  pdfStatus: a.pdfStatus,
  emailStatus: a.emailStatus,
  emailDelivery: a.emailDelivery ?? null,
  sheetsStatus: a.sheetsStatus,
  lastError: a.lastError ?? null,
  updatedAt: a.updatedAt ?? null,
})

const leadSummary = (l) => ({
  leadId: l.leadId,
  kind: l.kind,
  name: l.name,
  email: l.email,
  phone: l.phone,
  category: l.audit?.answers?.category?.label ?? null,
  industry: l.industry ?? null,
  source: l.source,
  submittedAt: l.submittedAt,
  receivedAt: l.createdAt,
  automation: automationOf(l.automation),
})

export async function listLeads(q) {
  const filter = leadFilter(q)
  const [items, total] = await Promise.all([
    Lead.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Lead.countDocuments(filter),
  ])
  return page(items.map(leadSummary), total, q)
}

const reportDetails = (r) => ({
  reportId: String(r._id),
  fileName: r.fileName ?? null,
  templateVersion: r.templateVersion,
  sizeBytes: r.sizeBytes ?? null,
  status: r.status,
  error: r.error ?? null,
  generatedAt: r.generatedAt ?? null,
  createdAt: r.createdAt,
})

export const emailDetails = (e) => ({
  emailLogId: String(e._id),
  template: e.template,
  templateVersion: e.templateVersion ?? null,
  test: e.idempotencyKey?.startsWith('test:') ?? false,
  to: e.to,
  subject: e.subject ?? null,
  status: e.status,
  providerMessageId: e.providerMessageId ?? null,
  attempts: e.attempts,
  error: e.error ?? null,
  errorKind: e.errorKind ?? null,
  sentAt: e.sentAt ?? null,
  deliveredAt: e.deliveredAt ?? null,
  firstOpenedAt: e.firstOpenedAt ?? null,
  firstClickedAt: e.firstClickedAt ?? null,
  bouncedAt: e.bouncedAt ?? null,
  complainedAt: e.complainedAt ?? null,
  openCount: e.openCount ?? 0,
  clickCount: e.clickCount ?? 0,
  createdAt: e.createdAt,
})

export const jobDetails = (j) => ({
  jobId: String(j._id),
  type: j.type,
  leadId: j.leadId,
  status: j.status,
  attempts: j.attempts,
  maxAttempts: j.maxAttempts,
  runAt: j.runAt,
  lockedBy: j.lockedBy ?? null,
  lastError: j.lastError ?? null,
  completedAt: j.completedAt ?? null,
  createdAt: j.createdAt,
  updatedAt: j.updatedAt,
})

// Everything about one lead — minus the internal duplicate-check keys and storage paths
export async function leadDetail(lead) {
  const [reports, emails, jobs] = await Promise.all([
    GeneratedReport.find({ lead: lead._id }).sort({ createdAt: -1 }).lean(),
    EmailLog.find({ lead: lead._id }).sort({ createdAt: -1 }).lean(),
    AutomationJob.find({ lead: lead._id }).sort({ createdAt: 1 }).lean(),
  ])
  const l = lead.toObject()
  return {
    ...leadSummary(l),
    business: l.business ?? null,
    needs: l.needs ?? [],
    budget: l.budget ?? null,
    contactMethod: l.contactMethod ?? null,
    message: l.message ?? null,
    reportSections: l.reportSections ?? [],
    audit: l.audit ?? null,
    extraFields: l.extraFields ?? null,
    request: l.request ?? null,
    reports: reports.map(reportDetails),
    emails: emails.map(emailDetails),
    jobs: jobs.map(jobDetails),
    notes: { opens: OPEN_NOTE },
  }
}

/* One timeline: the lead, its jobs, PDFs, emails and Resend events, oldest first */
export async function leadActivity(lead) {
  const [reports, emails, events, jobs] = await Promise.all([
    GeneratedReport.find({ lead: lead._id }).lean(),
    EmailLog.find({ lead: lead._id }).lean(),
    EmailEvent.find({ lead: lead._id }).lean(),
    AutomationJob.find({ lead: lead._id }).lean(),
  ])
  const items = [
    { at: lead.submittedAt, source: 'lead', event: 'submitted', message: `${lead.kind === 'audit' ? 'Get Audit' : 'Contact'} form: ${lead.source}` },
    { at: lead.createdAt, source: 'lead', event: 'received', message: `Saved as ${lead.leadId}` },
  ]
  for (const j of jobs) for (const h of j.history ?? []) items.push({ at: h.at, source: 'job', event: `${j.type} ${h.event}`, message: h.message ?? null })
  for (const r of reports) {
    if (r.status === 'generated') items.push({ at: r.generatedAt, source: 'pdf', event: 'generated', message: `${r.fileName} (${Math.round((r.sizeBytes ?? 0) / 1024)} KB)` })
    else if (r.status === 'failed') items.push({ at: r.updatedAt, source: 'pdf', event: 'failed', message: r.error ?? null })
  }
  for (const e of emails) {
    const test = e.idempotencyKey?.startsWith('test:') ? ' (test mode)' : ''
    if (e.sentAt) items.push({ at: e.sentAt, source: 'email', event: 'accepted by Resend', message: `To ${e.to}${test}: ${e.subject} · ${e.providerMessageId}` })
    if (e.status === 'failed' && !e.sentAt) items.push({ at: e.updatedAt, source: 'email', event: 'send failed', message: `${e.errorKind ?? ''} ${e.error ?? ''}`.trim() })
    if (e.status === 'suppressed') items.push({ at: e.createdAt, source: 'email', event: 'not sent', message: e.error ?? null })
  }
  for (const ev of events) {
    const what = ev.type.replace(/^email\./, '')
    let message = null
    if (what === 'opened') message = OPEN_NOTE
    if (what === 'clicked') message = ev.data?.click?.link ?? null
    if (what === 'bounced') message = [ev.data?.bounce?.type, ev.data?.bounce?.subType, ev.data?.bounce?.message].filter(Boolean).join(' · ') || null
    if (what === 'failed') message = ev.data?.failed?.reason ?? null
    items.push({ at: ev.occurredAt, source: 'resend', event: what.replace('_', ' '), message })
  }
  return items.filter((i) => i.at).sort((a, b) => new Date(a.at) - new Date(b.at))
}

/* ── Stats ───────────────────────────────────────────────────────────── */

const countBy = async (filter, field) => {
  const rows = await Lead.aggregate([{ $match: filter }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }])
  return Object.fromEntries(rows.filter((r) => r._id != null).map((r) => [r._id, r.n]))
}

/*
 * Totals for the leads matching the filters. Emails sent in test mode are
 * counted apart (testEmails) and left out of the email totals.
 */
export async function automationStats(q) {
  const filter = leadFilter(q)
  const filtered = Object.keys(filter).length > 0
  // The other collections are narrowed to the matching leads (all leads when there is no filter)
  const scope = filtered ? { lead: { $in: await Lead.find(filter).distinct('_id') } } : {}

  const [totalLeads, byKind, pdfSteps, emailSteps, delivery, sheetsSteps, pdfsGenerated, emailRows, jobRows] = await Promise.all([
    Lead.countDocuments(filter),
    countBy(filter, 'kind'),
    countBy(filter, 'automation.pdfStatus'),
    countBy(filter, 'automation.emailStatus'),
    countBy(filter, 'automation.emailDelivery'),
    countBy(filter, 'automation.sheetsStatus'),
    GeneratedReport.countDocuments({ ...scope, status: 'generated' }),
    EmailLog.aggregate([
      { $match: scope },
      { $addFields: { test: { $regexMatch: { input: '$idempotencyKey', regex: /^test:/ } } } },
      {
        $group: {
          _id: '$test',
          sent: { $sum: { $cond: [{ $ifNull: ['$providerMessageId', false] }, 1, 0] } },
          delivered: { $sum: { $cond: [{ $ifNull: ['$deliveredAt', false] }, 1, 0] } },
          opened: { $sum: { $cond: [{ $ifNull: ['$firstOpenedAt', false] }, 1, 0] } },
          clicked: { $sum: { $cond: [{ $ifNull: ['$firstClickedAt', false] }, 1, 0] } },
          bounced: { $sum: { $cond: [{ $eq: ['$status', 'bounced'] }, 1, 0] } },
          complained: { $sum: { $cond: [{ $ifNull: ['$complainedAt', false] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          suppressed: { $sum: { $cond: [{ $eq: ['$status', 'suppressed'] }, 1, 0] } },
          total: { $sum: 1 },
        },
      },
    ]),
    AutomationJob.aggregate([{ $match: scope }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ])

  const zero = { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, failed: 0, suppressed: 0 }
  const { _id, total, ...live } = emailRows.find((r) => r._id === false) ?? { ...zero }
  const jobs = Object.fromEntries(JOB_STATUS.map((s) => [s, jobRows.find((r) => r._id === s)?.n ?? 0]))

  return {
    filters: q,
    totals: {
      leads: totalLeads,
      auditLeads: byKind.audit ?? 0,
      contactLeads: byKind.contact ?? 0,
      pdfsGenerated,
      emailsSent: live.sent,
      emailsDelivered: live.delivered,
      emailsOpened: live.opened,
      emailsClicked: live.clicked,
      emailsBounced: live.bounced,
      emailsComplained: live.complained,
      emailsFailed: live.failed,
      emailsSuppressed: live.suppressed,
      testEmails: emailRows.find((r) => r._id === true)?.total ?? 0,
      pendingJobs: jobs.queued + jobs.processing,
      failedJobs: jobs.failed + jobs.dead,
    },
    byStatus: { pdf: pdfSteps, email: emailSteps, emailDelivery: delivery, sheets: sheetsSteps, jobs },
    notes: {
      sent: 'Accepted by Resend. Delivered means the recipient’s mail server took it.',
      opens: OPEN_NOTE,
    },
  }
}

/* ── Jobs ────────────────────────────────────────────────────────────── */

export async function listJobs(q) {
  const filter = {}
  if (q.status) filter.status = q.status
  if (q.type) filter.type = q.type
  if (q.leadId) filter.leadId = q.leadId
  const [items, total] = await Promise.all([
    AutomationJob.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    AutomationJob.countDocuments(filter),
  ])
  return page(items.map(jobDetails), total, q)
}
