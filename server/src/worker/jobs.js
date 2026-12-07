/*
 * What each queued job does. A handler returns a short note for the job's
 * history when it is done, or throws a JobError saying whether trying again
 * later can help and which step of the lead failed.
 *
 *  audit-report  1. the PDF (pdfService — reuses one already made)
 *                2. the email (emailService — never sends the same email twice)
 *                   EMAIL_MODE=off: no email; the lead shows emailStatus
 *                   'skipped' and an admin can send it later
 *                   (POST /api/leads/:id/email). Switching email on later
 *                   does not email old leads by itself.
 *  sheets-sync   the Google Sheet row (sheetsService)
 */
import { env } from '../config/environment.js'
import { Lead } from '../models/Lead.js'
import { EmailNotPossibleError, EmailSendError, sendAuditEmail } from '../services/emailService.js'
import { generateReport, ReportNotPossibleError } from '../services/pdfService.js'
import { appendLead } from '../services/sheetsService.js'

// step: which lead.automation.<step>Status the failure belongs to ('pdf', 'email', 'sheets')
export class JobError extends Error {
  constructor(message, { retryable, step }) {
    super(message)
    this.name = 'JobError'
    this.retryable = retryable
    this.step = step
  }
}

const setStep = (lead, step, status, note) =>
  Lead.updateOne(
    { _id: lead._id },
    note
      ? { $set: { [`automation.${step}Status`]: status, 'automation.lastError': note, 'automation.updatedAt': new Date() } }
      : { $set: { [`automation.${step}Status`]: status, 'automation.updatedAt': new Date() } },
  )

async function auditReport(lead) {
  // 1. The PDF
  try {
    await generateReport(lead)
  } catch (err) {
    throw new JobError(`PDF: ${err.message}`, { retryable: !(err instanceof ReportNotPossibleError), step: 'pdf' })
  }

  // 2. The email
  if (env.EMAIL_MODE === 'off') {
    await setStep(lead, 'email', 'skipped', 'Not emailed: email sending is off (EMAIL_MODE=off). Send it from the admin API when ready.')
    return 'PDF ready; email off (EMAIL_MODE=off)'
  }
  try {
    const { emailLog, duplicate } = await sendAuditEmail(lead)
    if (duplicate) return `PDF ready; email already sent (${emailLog.status})`
    if (emailLog.status === 'suppressed') return 'PDF ready; email not sent: the address bounced or complained before'
    return `PDF ready; email ${env.EMAIL_MODE === 'test' ? 'sent to the test inbox' : 'sent'} (${emailLog.providerMessageId})`
  } catch (err) {
    if (err instanceof EmailSendError) throw new JobError(`Email: ${err.message}`, { retryable: err.retryable, step: 'email' })
    if (err instanceof EmailNotPossibleError) throw new JobError(`Email: ${err.message}`, { retryable: false, step: 'email' })
    // Database or other unexpected trouble: worth another try
    throw new JobError(`Email: ${err.message}`, { retryable: true, step: 'email' })
  }
}

async function sheetsSync(lead) {
  if (!env.SHEETS_SYNC_ENABLED) {
    await setStep(lead, 'sheets', 'skipped', 'Not added to the Google Sheet: SHEETS_SYNC_ENABLED is off')
    return 'skipped: SHEETS_SYNC_ENABLED is off'
  }
  await setStep(lead, 'sheets', 'processing')
  try {
    await appendLead(lead)
  } catch (err) {
    // Every Sheet problem can clear up (Google down, script redeployed, secret fixed): retry
    throw new JobError(`Google Sheet: ${err.message}`, { retryable: true, step: 'sheets' })
  }
  await setStep(lead, 'sheets', 'completed')
  return 'row added to the Google Sheet'
}

export const handlers = {
  'audit-report': auditReport,
  'sheets-sync': sheetsSync,
}

// Which step a job type would fail on when the cause isn't known (a worker that stopped)
export function stepOf(type, lead) {
  if (type === 'sheets-sync') return 'sheets'
  return lead?.automation?.pdfStatus === 'completed' ? 'email' : 'pdf'
}
