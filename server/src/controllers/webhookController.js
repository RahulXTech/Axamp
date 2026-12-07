/*
 * POST /api/webhooks/resend — Resend's delivery events (sent, delivered, opened, bounced …).
 *
 * The request is checked with Resend's documented method: the Svix library
 * verifies the svix-id / svix-timestamp / svix-signature headers against the
 * endpoint's signing secret (RESEND_WEBHOOK_SECRET), over the raw body
 * exactly as it arrived, and refuses timestamps more than 5 minutes off
 * (replayed requests). Nothing is read from an unverified request.
 *
 * Answers: 200 recorded / duplicate / ignored · 401 bad signature ·
 * 503 not configured, or the email isn't recorded yet (Resend retries).
 */
import { Webhook } from 'svix'

import { env } from '../config/environment.js'
import { recordResendEvent } from '../services/webhookService.js'
import { ApiError } from '../utils/apiError.js'

export async function resendWebhook(req, res) {
  if (!env.RESEND_WEBHOOK_SECRET) throw new ApiError(503, 'NOT_CONFIGURED', 'This API is not configured')
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : ''
  const headers = {
    'svix-id': req.get('svix-id') ?? '',
    'svix-timestamp': req.get('svix-timestamp') ?? '',
    'svix-signature': req.get('svix-signature') ?? '',
  }

  try {
    // Throws unless the signature matches; it returns nothing (svix 2.x), so the body is parsed below
    new Webhook(env.RESEND_WEBHOOK_SECRET).verify(raw, headers)
  } catch {
    throw new ApiError(401, 'INVALID_SIGNATURE', 'Invalid signature')
  }
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Invalid request')
  }

  const { result, reason } = await recordResendEvent(headers['svix-id'], payload)
  if (result === 'retry-later') throw new ApiError(503, 'TRY_AGAIN', 'The email is not recorded yet, try again')
  res.json({ success: true, data: { result, ...(reason ? { reason } : {}) } })
}
