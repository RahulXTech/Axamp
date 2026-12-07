import express, { Router } from 'express'

import { resendWebhook } from '../controllers/webhookController.js'
import { webhookLimiter } from '../middleware/rateLimiter.js'

// Resend → delivery events. The raw body is kept: the signature is checked over the exact bytes sent.
export const webhookRoutes = Router()

webhookRoutes.post('/resend', webhookLimiter, express.raw({ type: '*/*', limit: '256kb' }), resendWebhook)
