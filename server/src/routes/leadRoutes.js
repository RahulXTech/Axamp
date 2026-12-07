import { Router } from 'express'

import { getLead, getLeadActivity, getLeads } from '../controllers/adminController.js'
import { postEmail, previewEmail, resendEmail } from '../controllers/emailController.js'
import { postLead } from '../controllers/leadController.js'
import { getReport, postReport } from '../controllers/reportController.js'
import { requireAdminKey, requireIngestKey } from '../middleware/authentication.js'
import { adminLimiter, leadIngestLimiter } from '../middleware/rateLimiter.js'
import { validateLead } from '../middleware/validation.js'

export const leadRoutes = Router()

// The website's server → a new lead
leadRoutes.post('/', leadIngestLimiter, requireIngestKey, validateLead, postLead)

// Admin: leads
leadRoutes.get('/', adminLimiter, requireAdminKey, getLeads)
leadRoutes.get('/:id', adminLimiter, requireAdminKey, getLead)
leadRoutes.get('/:id/activity', adminLimiter, requireAdminKey, getLeadActivity)

// Admin: a lead's PDF
leadRoutes.get('/:id/report', adminLimiter, requireAdminKey, getReport)
leadRoutes.post('/:id/report', adminLimiter, requireAdminKey, postReport)

// Admin: a lead's email
leadRoutes.get('/:id/email/preview', adminLimiter, requireAdminKey, previewEmail)
leadRoutes.post('/:id/email', adminLimiter, requireAdminKey, postEmail)
leadRoutes.post('/:id/resend-email', adminLimiter, requireAdminKey, resendEmail)
