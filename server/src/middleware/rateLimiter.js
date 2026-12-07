import { rateLimit } from 'express-rate-limit'

import { ApiError } from '../utils/apiError.js'

/*
 * POST /api/leads is called server to server (contact.php on Hostinger),
 * so every visitor arrives from the same IP: the limit is generous and is
 * there to stop a leaked key flooding the database, not to slow visitors.
 */
export const leadIngestLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests, please try again shortly')),
})

// Admin APIs: also slows down anyone guessing the admin key
export const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests, please try again shortly')),
})

// Resend's webhooks: bursts are normal (one event per delivery, open, click); the signature is the real check
export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests, please try again shortly')),
})
