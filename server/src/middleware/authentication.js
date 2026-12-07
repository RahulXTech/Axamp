/*
 * API-key checks. There is no login system on the site yet, so:
 *   INGEST_API_KEY  — the website's server (contact.php) → POST /api/leads
 *   ADMIN_API_KEY   — the admin APIs (later phases) and, later, a dashboard
 * Sent as "Authorization: Bearer <key>" (or "X-API-Key: <key>").
 * A key that isn't configured locks its routes (fail closed).
 */
import crypto from 'node:crypto'

import { env } from '../config/environment.js'
import { ApiError } from '../utils/apiError.js'

// Compare without leaking how much of the key matched through timing
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest()
export const safeEqual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b))

function presentedKey(req) {
  const auth = req.get('authorization') ?? ''
  const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1]
  return (bearer ?? req.get('x-api-key') ?? '').trim()
}

export function requireApiKey(settingName) {
  return (req, _res, next) => {
    const expected = env[settingName]
    if (!expected) return next(new ApiError(503, 'NOT_CONFIGURED', 'This API is not configured'))
    const given = presentedKey(req)
    if (!given || !safeEqual(given, expected)) return next(new ApiError(401, 'UNAUTHORIZED', 'Unauthorized'))
    next()
  }
}

export const requireIngestKey = requireApiKey('INGEST_API_KEY')
export const requireAdminKey = requireApiKey('ADMIN_API_KEY')
