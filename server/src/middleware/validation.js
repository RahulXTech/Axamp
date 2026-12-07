/*
 * What POST /api/leads accepts: exactly the fields the website's forms
 * already send to /api/contact, checked the same way api/contact.js and
 * public/api/contact.php do — the same required fields, the same error
 * messages, and long text trimmed to the same lengths rather than refused.
 */
import { z } from 'zod'

import { ApiError } from '../utils/apiError.js'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// Like api/contact.js's clean(): any value → trimmed string, cut to `max`
const text = (max) =>
  z.preprocess((v) => (v == null || typeof v === 'object' ? '' : String(v).trim().slice(0, max)), z.string())

const textList = (maxItems, maxLen) =>
  z.preprocess(
    (v) => (Array.isArray(v) ? v.map((n) => (n == null || typeof n === 'object' ? '' : String(n).trim().slice(0, maxLen))).filter(Boolean).slice(0, maxItems) : []),
    z.array(z.string()),
  )

// Sections of [label, value, note?] rows — capped as api/contact.js does
const reportSections = z.preprocess(
  (v) =>
    Array.isArray(v)
      ? v
          .slice(0, 8)
          .map((s) => ({
            title: s && typeof s === 'object' ? String(s.title ?? '').trim().slice(0, 120) : '',
            rows: Array.isArray(s?.rows)
              ? s.rows
                  .slice(0, 20)
                  .filter(Array.isArray)
                  .map((r) => r.slice(0, 3).map((c) => (c == null || typeof c === 'object' ? '' : String(c).trim().slice(0, 400))))
                  .filter((r) => r[0])
              : [],
          }))
          .filter((s) => s.title && s.rows.length)
      : [],
  z.array(z.object({ title: z.string(), rows: z.array(z.array(z.string())) })),
)

const KNOWN = new Set(['name', 'phone', 'email', 'business', 'industry', 'budget', 'method', 'message', 'source', 'needs', 'report', 'reportUrl', 'submittedAt', 'request'])

export const leadSchema = z
  .object({
    name: text(100),
    phone: text(30),
    email: text(120),
    business: text(120),
    industry: text(80),
    budget: text(80),
    method: text(30),
    message: text(3000),
    source: text(80),
    needs: textList(20, 80),
    report: reportSections,
    reportUrl: text(1000),
    // Filled in by the server that forwards the lead (contact.php), not by the visitor
    submittedAt: z.preprocess((v) => (v ? new Date(String(v)) : undefined), z.date().optional()).optional(),
    request: z
      .preprocess(
        (v) => (v && typeof v === 'object' ? v : {}),
        z.object({ receivedVia: text(40), ip: text(64), userAgent: text(300), referer: text(500) }),
      )
      .optional(),
  })
  .passthrough()
  .superRefine((v, ctx) => {
    // Same checks and wording as the existing mailers
    const digits = v.phone.replace(/\D/g, '')
    if (!v.name || digits.length < 10 || digits.length > 13) {
      ctx.addIssue({ code: 'custom', path: [v.name ? 'phone' : 'name'], message: 'Please add your name and a valid phone number.' })
    }
    if (!EMAIL_RE.test(v.email)) ctx.addIssue({ code: 'custom', path: ['email'], message: 'Please add a valid email address.' })
    if (v.submittedAt && Number.isNaN(v.submittedAt.getTime())) ctx.addIssue({ code: 'custom', path: ['submittedAt'], message: 'Invalid submittedAt' })
  })

// Any other field a form sends in future: kept (as short text), not dropped
function extraFields(body) {
  const extra = Object.entries(body)
    .filter(([k, v]) => !KNOWN.has(k) && /^[\w-]{1,40}$/.test(k) && v != null && typeof v !== 'object')
    .slice(0, 30)
    .map(([k, v]) => [k, String(v).trim().slice(0, 500)])
  return extra.length ? Object.fromEntries(extra) : undefined
}

// Express middleware: req.body → req.lead (clean), or a 400 with the first problem
export function validateLead(req, _res, next) {
  let body = req.body ?? {}
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      return next(new ApiError(400, 'INVALID_JSON', 'Invalid request'))
    }
  }
  if (typeof body !== 'object' || Array.isArray(body)) return next(new ApiError(400, 'INVALID_BODY', 'Invalid request'))

  const parsed = leadSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return next(new ApiError(400, 'VALIDATION_ERROR', issue.message, { field: issue.path.join('.') }))
  }

  req.lead = { ...pickKnown(parsed.data), extraFields: extraFields(body) }
  next()
}

const pickKnown = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => KNOWN.has(k)))
