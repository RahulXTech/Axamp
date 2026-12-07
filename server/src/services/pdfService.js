/*
 * Makes the personalised Lead Leakage Audit PDF for a lead and keeps it in
 * private storage. The worker (Phase 4) calls this for each queued
 * 'audit-report' job; the admin API can call it too.
 *
 *  - Only Get Audit leads whose answers are complete get a PDF.
 *  - A PDF already made for the lead with the same template version is
 *    reused (unless `force`), so a retried job never makes a second one.
 *  - Every attempt is recorded in generatedReports (template version, file
 *    name, storage reference, size, hash, status, error), and the lead's
 *    automation.pdfStatus follows along.
 */
import crypto from 'node:crypto'

import { GeneratedReport } from '../models/GeneratedReport.js'
import { Lead } from '../models/Lead.js'
import { TEMPLATE_VERSION } from '../pdf/content.js'
import { renderAuditPdf as defaultRenderer } from '../pdf/renderAuditPdf.js'
import { buildAuditView } from '../pdf/viewModel.js'
import { fileInfo, reportKey, saveFile, STORAGE_DRIVER } from './storageService.js'
import { logger } from '../utils/logger.js'

export class ReportNotPossibleError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ReportNotPossibleError'
  }
}

// The renderer can be swapped in tests (e.g. to simulate a failure)
let render = defaultRenderer
export const setRenderer = (fn) => {
  render = fn ?? defaultRenderer
}

const setPdfStatus = (lead, status, lastError) =>
  Lead.updateOne(
    { _id: lead._id },
    lastError
      ? { $set: { 'automation.pdfStatus': status, 'automation.lastError': lastError, 'automation.updatedAt': new Date() } }
      : { $set: { 'automation.pdfStatus': status, 'automation.updatedAt': new Date() }, $unset: { 'automation.lastError': 1 } },
  )

// The latest PDF made for a lead that is still in storage, or null
export async function latestReport(lead) {
  const report = await GeneratedReport.findOne({ lead: lead._id, status: 'generated' }).sort({ generatedAt: -1 })
  if (!report) return null
  return (await fileInfo(report.storage.key)) ? report : null
}

/*
 * lead: a Lead document.  → the GeneratedReport (status 'generated').
 * Throws ReportNotPossibleError for leads that can't have a PDF, or the
 * render / storage error (after recording it) so the caller can retry.
 */
export async function generateReport(lead, { force = false } = {}) {
  if (lead.kind !== 'audit') throw new ReportNotPossibleError('Only Get Audit leads get a PDF report')
  if (!lead.audit?.valid || !lead.audit.query) throw new ReportNotPossibleError(lead.audit?.invalidReason || 'This lead has no complete audit answers')

  if (!force) {
    const existing = await GeneratedReport.findOne({ lead: lead._id, templateVersion: TEMPLATE_VERSION, status: 'generated' }).sort({ generatedAt: -1 })
    if (existing && (await fileInfo(existing.storage.key))) {
      await setPdfStatus(lead, 'completed')
      return existing
    }
  }

  const report = await GeneratedReport.create({ lead: lead._id, leadId: lead.leadId, templateVersion: TEMPLATE_VERSION, status: 'pending' })
  await setPdfStatus(lead, 'processing')

  try {
    const view = buildAuditView({ name: lead.name, leadId: lead.leadId, submittedAt: lead.submittedAt, query: lead.audit.query })
    const started = Date.now()
    const pdf = await render(view)
    const sha256 = crypto.createHash('sha256').update(pdf).digest('hex')
    const storage = await saveFile(reportKey(lead.leadId, sha256), pdf)

    report.set({ fileName: view.fileName, storage, sizeBytes: pdf.length, sha256, status: 'generated', generatedAt: new Date() })
    await report.save()
    await setPdfStatus(lead, 'completed')
    logger.info('PDF report generated', { leadId: lead.leadId, bytes: pdf.length, ms: Date.now() - started, driver: STORAGE_DRIVER })
    return report
  } catch (err) {
    report.set({ status: 'failed', error: String(err?.message ?? err).slice(0, 1000) })
    await report.save().catch(() => {})
    await setPdfStatus(lead, 'failed', `PDF generation failed: ${err?.message ?? err}`).catch(() => {})
    logger.error('PDF report failed', { leadId: lead.leadId, err })
    throw err
  }
}
