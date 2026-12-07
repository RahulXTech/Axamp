/*
 * One JSON line per log entry, on stdout / stderr (hosts collect both).
 * Customer details are masked: a log line never carries a full name,
 * email address, phone number or message.
 */
import { env } from '../config/environment.js'

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 }
const PRIVATE = new Set(['name', 'email', 'phone', 'mobile', 'message', 'authorization', 'x-api-key', 'apiKey', 'secret'])

const maskEmail = (v) => String(v).replace(/^(.).*(@.*)$/, '$1***$2')

function redact(value, depth = 0) {
  if (value == null || depth > 4) return value
  if (value instanceof Error) return { name: value.name, message: value.message, code: value.code, stack: value.stack }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1))
  if (typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => {
      if (!PRIVATE.has(k)) return [k, redact(v, depth + 1)]
      if (v == null || v === '') return [k, v]
      return [k, k === 'email' ? maskEmail(v) : '[redacted]']
    }),
  )
}

function write(level, msg, context) {
  if (LEVELS[level] < LEVELS[env.LOG_LEVEL]) return
  if (env.NODE_ENV === 'test' && level !== 'error') return
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...redact(context ?? {}) })
  ;(level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(`${line}\n`)
}

export const logger = {
  debug: (msg, ctx) => write('debug', msg, ctx),
  info: (msg, ctx) => write('info', msg, ctx),
  warn: (msg, ctx) => write('warn', msg, ctx),
  error: (msg, ctx) => write('error', msg, ctx),
}

export { redact }
