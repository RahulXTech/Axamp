import { createLead } from '../services/leadService.js'
import { ApiError } from '../utils/apiError.js'

const IDEMPOTENCY_KEY = /^[\w:.-]{8,200}$/

/*
 * POST /api/leads
 * 201 → saved:            { success: true, message: 'Lead received', data: { leadId, duplicate: false, kind, automation } }
 * 200 → already received: the same reply, duplicate: true (a retry never makes a second lead)
 * Answers straight away; the PDF and email happen in the background.
 */
export async function postLead(req, res) {
  const idempotencyKey = req.get('idempotency-key')?.trim() || undefined
  if (idempotencyKey && !IDEMPOTENCY_KEY.test(idempotencyKey)) {
    throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 8–200 letters, digits or : . _ -')
  }

  const { lead, duplicate } = await createLead(req.lead, { idempotencyKey })
  const { sheetsStatus, pdfStatus, emailStatus } = lead.automation ?? {}

  res.status(duplicate ? 200 : 201).json({
    success: true,
    message: duplicate ? 'Lead already received' : 'Lead received',
    data: { leadId: lead.leadId, duplicate, kind: lead.kind, automation: { sheetsStatus, pdfStatus, emailStatus } },
  })
}
