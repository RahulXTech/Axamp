import { Router } from 'express'

import { getJobs, getStats, retryJob } from '../controllers/adminController.js'
import { requireAdminKey } from '../middleware/authentication.js'
import { adminLimiter } from '../middleware/rateLimiter.js'

// Admin: the automation as a whole
export const automationRoutes = Router()

automationRoutes.get('/stats', adminLimiter, requireAdminKey, getStats)
automationRoutes.get('/jobs', adminLimiter, requireAdminKey, getJobs)
automationRoutes.post('/jobs/:id/retry', adminLimiter, requireAdminKey, retryJob)
