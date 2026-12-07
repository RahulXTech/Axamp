/*
 * Resend's webhook events → email tracking. The signature is checked
 * before this runs (controllers/webhookController.js).
 *
 *  - Every email event for one of our emails is kept in emailEvents, linked
 *    to its email log and lead through Resend's email id (providerMessageId).
 *  - Resend can deliver an event more than once; its svix-id is unique in
 *    emailEvents, so each event is applied to the email once.
 *  - Events can arrive out of order, so the email's status only moves
 *    forwards (sent → delivered → opened → clicked), and a bounce,
 *    complaint, failure or suppression always wins.
 *  - First-time timestamps (deliveredAt, firstOpenedAt …) keep the earliest
 *    value; open and click counts add up.
 *  - An event for an email this system didn't send (e.g. the website's own
 *    notification emails on the same Resend account) is ignored. One for an
 *    email we sent but haven't recorded yet (the webhook beat our database
 *    write) is refused, so Resend tries again a few seconds later.
 *
 * "Opened" only means the tracking image loaded. Apple Mail Privacy
 * Protection and company mail scanners load images automatically, and many
 * mail apps block them, so opens are a rough signal, not proof of reading.
 * "Accepted" by the API (status 'sent') is not "delivered" either: only the
 * email.delivered event says the recipient's mail server took it.
 */
import { EmailEvent } from '../models/EmailEvent.js'
import { EmailLog } from '../models/EmailLog.js'
import { Lead } from '../models/Lead.js'
import { logger } from '../utils/logger.js'

const STATUS_OF = {
  'email.sent': 'sent',
  'email.delivery_delayed': 'delivery_delayed',
  'email.delivered': 'delivered',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.failed': 'failed',
  'email.suppressed': 'suppressed',
}
// Kept as history, but don't change the status
const HISTORY_ONLY = new Set(['email.scheduled'])

const PROGRESS = ['queued', 'sent', 'delivery_delayed', 'delivered', 'opened', 'clicked']
const PROBLEMS = ['bounced', 'complained', 'failed', 'suppressed']
const FIRST_AT = { delivered: 'deliveredAt', opened: 'firstOpenedAt', clicked: 'firstClickedAt', bounced: 'bouncedAt', complained: 'complainedAt' }
// The automation step failed: the customer did not get the email
const NOT_RECEIVED = { bounced: 'bounced', failed: 'failed to send', suppressed: 'was suppressed by Resend (the address bounced or complained before)' }

export const OPEN_NOTE =
  'An open means the tracking image loaded. Apple Mail Privacy Protection and mail scanners load it automatically, and many mail apps block it, so opens are a rough signal, not proof that someone read the email.'

const STALE_PROCESSING_MS = 60_000

function tagValue(tags, name) {
  if (Array.isArray(tags)) return tags.find((t) => t?.name === name)?.value
  return tags?.[name]
}

function validDate(...values) {
  for (const v of values) {
    const d = v ? new Date(v) : null
    if (d && !Number.isNaN(d.getTime())) return d
  }
  return new Date()
}

// The details worth keeping — not the recipient's IP address
function eventData(d = {}) {
  const out = {}
  if (d.bounce) out.bounce = { type: d.bounce.type, subType: d.bounce.subType, message: d.bounce.message, diagnosticCode: d.bounce.diagnosticCode }
  if (d.click) out.click = { link: d.click.link, timestamp: d.click.timestamp, userAgent: d.click.userAgent }
  if (d.failed) out.failed = { reason: d.failed.reason }
  if (d.tags) out.tags = d.tags
  return Object.keys(out).length ? out : undefined
}

function problemMessage(status, data) {
  if (status === 'bounced') return [data?.bounce?.type, data?.bounce?.subType, data?.bounce?.message].filter(Boolean).join(' · ') || 'bounced'
  if (status === 'failed') return data?.failed?.reason || 'failed'
  if (status === 'complained') return 'The recipient marked the email as spam'
  return status
}

async function applyToLog(event) {
  const status = STATUS_OF[event.type]
  if (!status) return
  const at = event.occurredAt

  // Timestamps and counts, whatever the order the events arrive in
  const update = { $max: { lastEventAt: at } }
  if (FIRST_AT[status]) update.$min = { [FIRST_AT[status]]: at }
  if (status === 'opened') update.$inc = { openCount: 1 }
  if (status === 'clicked') update.$inc = { clickCount: 1 }
  if (PROBLEMS.includes(status) && status !== 'complained') update.$set = { error: `Resend: ${problemMessage(status, event.data)}`.slice(0, 1000), errorKind: 'permanent' }
  await EmailLog.updateOne({ _id: event.emailLog }, update)

  // The status: forwards only; problems always win (the first problem stays)
  const from = PROBLEMS.includes(status) ? PROGRESS : PROGRESS.slice(0, PROGRESS.indexOf(status))
  await EmailLog.updateOne({ _id: event.emailLog, status: { $in: from } }, { $set: { status } })

  // The lead shows its latest email's status
  const log = await EmailLog.findById(event.emailLog)
  const latest = await EmailLog.findOne({ lead: log.lead }, { _id: 1 }).sort({ createdAt: -1 })
  if (!latest?._id.equals(log._id)) return
  const set = { 'automation.emailDelivery': log.status, 'automation.updatedAt': new Date() }
  if (NOT_RECEIVED[status] && log.status === status) {
    set['automation.emailStatus'] = 'failed'
    set['automation.lastError'] = `The email ${NOT_RECEIVED[status]}: ${problemMessage(status, event.data)}`.slice(0, 1000)
  }
  if (status === 'complained') set['automation.lastError'] = 'The recipient marked the email as spam: they will not be emailed again'
  await Lead.updateOne({ _id: log.lead }, { $set: set })
}

/*
 * eventId: the svix-id header.  payload: the verified JSON.
 * → { result: 'applied' | 'duplicate' | 'ignored' | 'retry-later', event? }
 */
export async function recordResendEvent(eventId, payload) {
  const type = String(payload?.type ?? '')
  const data = payload?.data ?? {}
  if (!STATUS_OF[type] && !HISTORY_ONLY.has(type)) return { result: 'ignored', reason: `not an email delivery event (${type || 'no type'})` }
  if (!data.email_id) return { result: 'ignored', reason: 'no email id' }

  let event = await EmailEvent.findOne({ eventId })
  if (!event) {
    const log = await EmailLog.findOne({ providerMessageId: data.email_id }, { _id: 1, lead: 1, leadId: 1 })
    if (!log) {
      // Ours (it carries our lead_id tag) but not recorded yet: let Resend retry. Not ours: ignore.
      const leadId = tagValue(data.tags, 'lead_id')
      if (leadId && (await Lead.exists({ leadId }))) return { result: 'retry-later', reason: 'the email is not recorded yet' }
      return { result: 'ignored', reason: 'not an email sent by this system' }
    }
    try {
      event = await EmailEvent.create({
        eventId,
        type,
        providerMessageId: data.email_id,
        emailLog: log._id,
        lead: log.lead,
        leadId: log.leadId,
        occurredAt: validDate(data.click?.timestamp, payload.created_at),
        data: eventData(data),
      })
    } catch (err) {
      if (err?.code !== 11000) throw err
      event = await EmailEvent.findOne({ eventId }) // a second copy arrived at the same moment
    }
  }
  if (event.processedAt) return { result: 'duplicate', event }

  // Only one copy applies it; a copy whose processing stopped half-way is picked up after a minute
  const claimed = await EmailEvent.updateOne(
    { _id: event._id, processedAt: null, $or: [{ processingAt: null }, { processingAt: { $lt: new Date(Date.now() - STALE_PROCESSING_MS) } }] },
    { $set: { processingAt: new Date() } },
  )
  if (claimed.modifiedCount === 0) return { result: 'duplicate', event }

  await applyToLog(event)
  await EmailEvent.updateOne({ _id: event._id }, { $set: { processedAt: new Date() } })
  logger.info('Email event recorded', { type, leadId: event.leadId, providerMessageId: event.providerMessageId })
  return { result: 'applied', event }
}
