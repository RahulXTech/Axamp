import { Router } from 'express'

import { postLead } from '../controllers/leadController.js'
import { requireIngestKey } from '../middleware/authentication.js'
import { leadIngestLimiter } from '../middleware/rateLimiter.js'
import { validateLead } from '../middleware/validation.js'

// Admin routes (GET /api/leads, /:id, /:id/activity, /:id/report, /:id/resend-email) come in later phases
export const leadRoutes = Router()

leadRoutes.post('/', leadIngestLimiter, requireIngestKey, validateLead, postLead)
