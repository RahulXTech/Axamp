import { ApiError } from '../utils/apiError.js'
import { logger } from '../utils/logger.js'

export function notFound(req, _res, next) {
  next(new ApiError(404, 'NOT_FOUND', 'Not found'))
}

/*
 * Every error → { success: false, message, error: { code, details? } }.
 * `success` and `message` are what the website's forms already read from
 * /api/contact. Unexpected errors are logged and answered without detail.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let e = err
  if (!(e instanceof ApiError)) {
    if (err?.type === 'entity.parse.failed') e = new ApiError(400, 'INVALID_JSON', 'Invalid request')
    else if (err?.type === 'entity.too.large') e = new ApiError(413, 'TOO_LARGE', 'Request is too large')
    else if (/^Mongo|^MongooseServerSelection/.test(err?.name ?? '')) e = new ApiError(503, 'DATABASE_UNAVAILABLE', 'Service temporarily unavailable')
    else e = new ApiError(500, 'SERVER_ERROR', 'Server error')
  }

  if (e.status >= 500) logger.error('Request failed', { method: req.method, path: req.path, code: e.code, err })

  if (res.headersSent) return
  res.status(e.status).json({ success: false, message: e.message, error: { code: e.code, ...(e.details ? { details: e.details } : {}) } })
}
