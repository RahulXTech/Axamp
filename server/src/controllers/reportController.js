/*
 * Admin access to a lead's PDF (ADMIN_API_KEY):
 *   GET  /api/leads/:id/report   download the latest PDF (?disposition=inline to view in the browser)
 *   POST /api/leads/:id/report   make it now (?force=1 to make a fresh one) → its details, not the file
 * :id is the Lead ID (AXL-000123) or the MongoDB id.
 * The server path of a PDF is never sent — only the file, or its details.
 */
import mongoose from 'mongoose'

import { Lead } from '../models/Lead.js'
import { generateReport, latestReport, ReportNotPossibleError } from '../services/pdfService.js'
import { openFile } from '../services/storageService.js'
import { ApiError } from '../utils/apiError.js'

const LEAD_ID = /^AXL-\d{6,}$/

export async function findLeadParam(id) {
  let lead
  if (LEAD_ID.test(id)) lead = await Lead.findOne({ leadId: id })
  else if (mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(id)) lead = await Lead.findById(id)
  else throw new ApiError(400, 'INVALID_LEAD_ID', 'Use a Lead ID like AXL-000123')
  if (!lead) throw new ApiError(404, 'LEAD_NOT_FOUND', 'Lead not found')
  return lead
}

const details = (r) => ({
  reportId: String(r._id),
  leadId: r.leadId,
  fileName: r.fileName,
  templateVersion: r.templateVersion,
  sizeBytes: r.sizeBytes,
  status: r.status,
  generatedAt: r.generatedAt,
})

export async function getReport(req, res) {
  const lead = await findLeadParam(req.params.id)
  const report = await latestReport(lead)
  if (!report) throw new ApiError(404, 'REPORT_NOT_FOUND', 'No PDF has been made for this lead yet')

  const inline = req.query.disposition === 'inline'
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': String(report.sizeBytes),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${report.fileName}"`,
    // Customer data: never cached by browsers or proxies
    'Cache-Control': 'private, no-store',
  })
  const stream = openFile(report.storage.key)
  stream.on('error', (err) => {
    if (!res.headersSent) res.status(500)
    res.destroy(err)
  })
  stream.pipe(res)
}

export async function postReport(req, res) {
  const lead = await findLeadParam(req.params.id)
  const force = ['1', 'true'].includes(String(req.query.force ?? ''))
  try {
    const report = await generateReport(lead, { force })
    res.status(201).json({ success: true, message: 'PDF ready', data: details(report) })
  } catch (err) {
    if (err instanceof ReportNotPossibleError) throw new ApiError(409, 'REPORT_NOT_POSSIBLE', err.message)
    throw err
  }
}
