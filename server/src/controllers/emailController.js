/*
 * Admin access to a lead's email (ADMIN_API_KEY):
 *   GET  /api/leads/:id/email/preview          the email as the customer will see it (?format=text for the plain version)
 *   POST /api/leads/:id/email                  send it now (?force=1 to send it again) → the email log
 *   POST /api/leads/:id/resend-email           send it again (the same as ?force=1)
 * Sending follows EMAIL_MODE: off (refused), test (to EMAIL_TEST_RECIPIENT only), live.
 */
import { inlineLogoForPreview } from '../email/layout.js'
import { buildAuditEmail, EmailNotPossibleError, EmailSendError, sendAuditEmail } from '../services/emailService.js'
import { ReportNotPossibleError } from '../services/pdfService.js'
import { ApiError } from '../utils/apiError.js'
import { findLeadParam } from './reportController.js'

const details = (log) => ({
  emailLogId: String(log._id),
  leadId: log.leadId,
  template: log.template,
  templateVersion: log.templateVersion,
  to: log.to,
  subject: log.subject,
  status: log.status,
  providerMessageId: log.providerMessageId ?? null,
  sentAt: log.sentAt ?? null,
  attempts: log.attempts,
  error: log.error ?? null,
  errorKind: log.errorKind ?? null,
})

export async function previewEmail(req, res) {
  const lead = await findLeadParam(req.params.id)
  if (lead.kind !== 'audit' || !lead.audit?.valid) throw new ApiError(409, 'EMAIL_NOT_POSSIBLE', 'Only Get Audit leads with complete answers get the report email')
  const email = buildAuditEmail(lead)
  res.set({ 'Cache-Control': 'private, no-store', 'X-Email-Subject': encodeURIComponent(email.subject) })
  if (req.query.format === 'text') return res.type('text/plain; charset=utf-8').send(email.text)
  res.type('html').send(inlineLogoForPreview(email.html))
}

export const postEmail = (req, res) => send(req, res, ['1', 'true'].includes(String(req.query.force ?? '')))

// POST /api/leads/:id/resend-email: always a new email, even when one was sent
export const resendEmail = (req, res) => send(req, res, true)

async function send(req, res, force) {
  const lead = await findLeadParam(req.params.id)
  try {
    const { emailLog, duplicate } = await sendAuditEmail(lead, { force })
    res.status(duplicate ? 200 : 201).json({
      success: true,
      message: duplicate ? 'Already sent — add ?force=1 to send it again' : emailLog.status === 'suppressed' ? 'Not sent: this address bounced or complained before' : 'Email sent',
      data: { duplicate, ...details(emailLog) },
    })
  } catch (err) {
    if (err instanceof EmailNotPossibleError) throw new ApiError(409, err.code, err.message)
    if (err instanceof ReportNotPossibleError) throw new ApiError(409, 'REPORT_NOT_POSSIBLE', err.message)
    if (err instanceof EmailSendError) {
      throw new ApiError(err.retryable ? 503 : 502, 'EMAIL_SEND_FAILED', err.message, err.emailLog ? { retryable: err.retryable, ...details(err.emailLog) } : { retryable: err.retryable })
    }
    throw err
  }
}
