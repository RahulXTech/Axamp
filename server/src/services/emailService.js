/*
 * Emails a Get Audit lead their personalised PDF through Resend.
 * The worker (Phase 4) calls sendAuditEmail() after the PDF step; the admin
 * API can call it too.
 *
 * Safety, in order:
 *  1. EMAIL_MODE: 'off' sends nothing; 'test' sends every email to
 *     EMAIL_TEST_RECIPIENT instead of the customer (no BCC); only 'live'
 *     reaches customers.
 *  2. One email per lead: the EmailLog idempotency key "audit-report:AXL-…"
 *     is unique in MongoDB and is also sent to Resend as its Idempotency-Key,
 *     so a retry, a double click or two workers can never send it twice.
 *     Sending again on purpose needs `force` (a new key: "…:again-2").
 *  3. Addresses that bounced or complained before are not emailed again.
 *  4. Every attempt is recorded (EmailLog): recipient, subject, attachment,
 *     Resend message id, sending time, API response, error and its kind.
 */
import { env } from '../config/environment.js'
import { renderEmail, auditEmailContext, templateForLead } from '../email/templateService.js'
import { logoAttachment } from '../email/layout.js'
import { ResendError, sendEmail } from '../email/resendClient.js'
import { EmailLog } from '../models/EmailLog.js'
import { Lead } from '../models/Lead.js'
import { buildAuditView } from '../pdf/viewModel.js'
import { generateReport } from './pdfService.js'
import { readFile } from './storageService.js'
import { logger } from '../utils/logger.js'

// A lead that can't (or mustn't) get this email — not a failure to retry
export class EmailNotPossibleError extends Error {
  constructor(message, code = 'EMAIL_NOT_POSSIBLE') {
    super(message)
    this.name = 'EmailNotPossibleError'
    this.code = code
  }
}

// The send itself failed. `retryable` says whether trying again later can work.
export class EmailSendError extends Error {
  constructor(message, { retryable, emailLog }) {
    super(message)
    this.name = 'EmailSendError'
    this.retryable = retryable
    this.emailLog = emailLog
  }
}

const SENT = ['sent', 'delivery_delayed', 'delivered', 'opened', 'clicked']
const STALE_MS = 2 * 60 * 1000 // a 'queued' attempt older than this was interrupted: safe to retry with the same key

// delivery: the latest email's status (automation.emailDelivery); webhooks move it on from 'sent'
const setEmailStatus = (lead, status, lastError, delivery) => {
  const set = { 'automation.emailStatus': status, 'automation.updatedAt': new Date(), ...(delivery ? { 'automation.emailDelivery': delivery } : {}) }
  return Lead.updateOne(
    { _id: lead._id },
    lastError ? { $set: { ...set, 'automation.lastError': lastError } } : { $set: set, $unset: { 'automation.lastError': 1 } },
  )
}

// Has this address bounced or complained on any earlier email?
async function isSuppressed(lead) {
  const sameAddress = await Lead.find({ emailNormalized: lead.emailNormalized }, { _id: 1 }).lean()
  return EmailLog.exists({ lead: { $in: sameAddress.map((l) => l._id) }, status: { $in: ['bounced', 'complained'] } })
}

// The email, ready to send — also used by the admin preview
export function buildAuditEmail(lead) {
  const view = buildAuditView({ name: lead.name, leadId: lead.leadId, submittedAt: lead.submittedAt, query: lead.audit.query })
  return { view, ...renderEmail(templateForLead(lead), auditEmailContext(lead, view)) }
}

function checkLead(lead) {
  if (templateForLead(lead) !== 'audit-report') throw new EmailNotPossibleError('Only Get Audit leads get the report email')
  if (!lead.audit?.valid || !lead.audit.query) throw new EmailNotPossibleError(lead.audit?.invalidReason || 'This lead has no complete audit answers')
  if (!lead.email) throw new EmailNotPossibleError('This lead has no email address')
}

/*
 * → { emailLog, duplicate }  (duplicate: it had already been sent, nothing new was sent)
 * Throws EmailNotPossibleError (don't retry) or EmailSendError (retry if .retryable).
 */
export async function sendAuditEmail(lead, { force = false } = {}) {
  checkLead(lead)
  const mode = env.EMAIL_MODE
  if (mode === 'off') throw new EmailNotPossibleError('Email sending is switched off (EMAIL_MODE=off)', 'EMAIL_DISABLED')

  const prefix = `${mode === 'test' ? 'test:' : ''}audit-report:${lead.leadId}`
  let emailLog = await EmailLog.findOne({ idempotencyKey: prefix })
  let key = prefix

  if (emailLog && !force) {
    if (SENT.includes(emailLog.status)) {
      await setEmailStatus(lead, 'completed')
      return { emailLog, duplicate: true }
    }
    if (emailLog.status === 'suppressed') return { emailLog, duplicate: true }
    if (emailLog.status === 'failed' && emailLog.errorKind === 'permanent') {
      throw new EmailNotPossibleError(`The last attempt failed permanently (${emailLog.error}). Fix it, then send again with force.`, 'EMAIL_FAILED_PERMANENTLY')
    }
    if (emailLog.status === 'queued' && Date.now() - emailLog.updatedAt.getTime() < STALE_MS) {
      throw new EmailSendError('This email is being sent right now', { retryable: true, emailLog })
    }
    // a temporary failure, or an interrupted attempt: retry with the same key (Resend won't send it twice)
  } else if (emailLog && force) {
    // Every attempt for this lead adds one log, so the number only grows: the new key is always unused
    const count = await EmailLog.countDocuments({ lead: lead._id, template: 'audit-report' })
    emailLog = null
    key = `${prefix}:again-${count + 1}`
  }

  if (!emailLog && (await isSuppressed(lead))) {
    const suppressed = await EmailLog.create({
      lead: lead._id,
      leadId: lead.leadId,
      template: 'audit-report',
      to: lead.email,
      idempotencyKey: key,
      status: 'suppressed',
      error: 'This address bounced or complained before',
      errorKind: 'permanent',
    })
    await setEmailStatus(lead, 'skipped', 'Email not sent: the address bounced or complained before', 'suppressed')
    return { emailLog: suppressed, duplicate: false }
  }

  // The PDF: the one already made for this lead, or a new one
  const report = await generateReport(lead)
  const pdf = await readFile(report.storage.key)
  const email = buildAuditEmail(lead)

  const to = mode === 'test' ? env.EMAIL_TEST_RECIPIENT : lead.email
  const bcc = mode === 'test' ? [] : env.EMAIL_BCC
  const subject = mode === 'test' ? `[TEST for ${lead.leadId}] ${email.subject}` : email.subject

  const fields = {
    report: report._id,
    templateVersion: email.templateVersion,
    to,
    from: env.EMAIL_FROM,
    replyTo: env.EMAIL_REPLY_TO,
    bcc,
    subject,
    attachments: [{ fileName: report.fileName, sizeBytes: pdf.length }],
    status: 'queued',
    error: null,
    errorKind: null,
  }
  if (emailLog) {
    emailLog.set(fields)
    emailLog.attempts += 1
    await emailLog.save()
  } else {
    try {
      emailLog = await EmailLog.create({ lead: lead._id, leadId: lead.leadId, template: email.template, idempotencyKey: key, attempts: 1, ...fields })
    } catch (err) {
      // Someone else started the same email a moment ago
      if (err?.code === 11000) throw new EmailSendError('This email is being sent right now', { retryable: true, emailLog: null })
      throw err
    }
  }
  await setEmailStatus(lead, 'processing', null, 'queued')

  try {
    const result = await sendEmail(
      {
        from: env.EMAIL_FROM,
        to: [to],
        bcc,
        replyTo: env.EMAIL_REPLY_TO,
        subject,
        html: email.html,
        text: email.text,
        attachments: [{ filename: report.fileName, content: pdf }, logoAttachment()],
        tags: [
          { name: 'lead_id', value: lead.leadId },
          { name: 'template', value: email.template },
        ],
      },
      { apiKey: env.RESEND_API_KEY, idempotencyKey: emailLog.idempotencyKey },
    )
    emailLog.set({ status: 'sent', providerMessageId: result.id, sentAt: new Date(), apiResponse: { status: result.status, body: result.body } })
    await emailLog.save()
    await setEmailStatus(lead, 'completed', null, 'sent')
    logger.info('Email sent', { leadId: lead.leadId, mode, emailLogId: String(emailLog._id), providerMessageId: result.id })
    return { emailLog, duplicate: false }
  } catch (err) {
    const kind = err instanceof ResendError ? err.kind : 'temporary'
    emailLog.set({ status: 'failed', errorKind: kind, error: String(err?.message ?? err).slice(0, 1000), apiResponse: err instanceof ResendError ? { status: err.status, body: err.body } : null })
    await emailLog.save().catch(() => {})
    await setEmailStatus(lead, 'failed', `Email failed (${kind}): ${err?.message ?? err}`, 'failed').catch(() => {})
    logger.error('Email failed', { leadId: lead.leadId, mode, kind, status: err?.status, err })
    throw new EmailSendError(String(err?.message ?? err), { retryable: kind === 'temporary', emailLog })
  }
}
