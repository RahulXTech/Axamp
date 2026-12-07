/*
 * The MongoDB-backed automation queue (collection: automationJobs).
 * No Redis needed: the queue lives in the same database as the leads, so a
 * job can never be lost between "lead saved" and "job queued" for long —
 * and a lead whose job couldn't be queued gets it on the next retry
 * (leadService.ensureJobs).
 *
 * Life of a job:
 *   queued ──claim──▶ processing ──▶ completed
 *                         │
 *                         ├─ temporary failure, attempts left ──▶ queued again, runAt = now + backoff
 *                         ├─ temporary failure, no attempts left ─▶ dead
 *                         └─ permanent failure ───────────────────▶ failed
 *   A worker that dies mid-job leaves it 'processing'; once its lock is
 *   older than JOB_LOCK_MINUTES the next worker puts it back in the queue
 *   (or marks it dead if that was its last attempt).
 *
 * One job per (type, lead): the unique `uniqueKey` index turns a second
 * enqueue — a retried request, or two at once — into a no-op that returns
 * the job already there. Claiming is one atomic findOneAndUpdate, so two
 * workers can never take the same job.
 */
import { env } from '../config/environment.js'
import { AutomationJob } from '../models/AutomationJob.js'
import { JOB_STATUS, JOB_TYPES } from '../models/statuses.js'

const isDuplicateKey = (err) => err?.code === 11000

export async function enqueue(type, lead, { runAt = new Date(), maxAttempts = env.JOB_MAX_ATTEMPTS } = {}) {
  const uniqueKey = `${type}:${lead.leadId}`
  try {
    const job = await AutomationJob.create({
      type,
      lead: lead._id,
      leadId: lead.leadId,
      uniqueKey,
      runAt,
      maxAttempts,
      history: [{ event: 'queued' }],
    })
    return { job, created: true }
  } catch (err) {
    if (!isDuplicateKey(err)) throw err
    return { job: await AutomationJob.findOne({ uniqueKey }), created: false }
  }
}

/*
 * The wait before retry number `attempt` + 1: JOB_RETRY_BASE_SECONDS doubled
 * for every attempt so far, capped at JOB_RETRY_MAX_SECONDS, ±10% so jobs that
 * failed together don't all retry in the same second.
 */
export function retryDelayMs(attempt, random = Math.random) {
  const base = Math.min(env.JOB_RETRY_MAX_SECONDS, env.JOB_RETRY_BASE_SECONDS * 2 ** Math.max(0, attempt - 1))
  return Math.round(base * 1000 * (0.9 + 0.2 * random()))
}

// The oldest job that is due, now held by this worker (or null)
export function claimNext(workerId, now = new Date()) {
  return AutomationJob.findOneAndUpdate(
    { status: 'queued', runAt: { $lte: now } },
    {
      $set: { status: 'processing', lockedBy: workerId, lockedAt: now },
      $inc: { attempts: 1 },
      $push: { history: { at: now, event: 'started', message: workerId } },
    },
    { sort: { runAt: 1 }, returnDocument: 'after' },
  )
}

// Changes a job only while this worker still holds it (a lock that expired may have been taken over)
const whileHeld = (job, workerId) => ({ _id: job._id, status: 'processing', lockedBy: workerId })
const unlock = { lockedBy: 1, lockedAt: 1 }

export async function completeJob(job, workerId, message = 'done') {
  const now = new Date()
  const res = await AutomationJob.updateOne(whileHeld(job, workerId), {
    $set: { status: 'completed', completedAt: now },
    $unset: { ...unlock, lastError: 1 },
    $push: { history: { at: now, event: 'completed', message } },
  })
  return res.modifiedCount === 1
}

/*
 * After a failed attempt → { status: 'queued' | 'failed' | 'dead', runAt? }
 * retryable: false = a permanent failure (trying again can't help).
 */
export async function failJob(job, workerId, error, { retryable }) {
  const now = new Date()
  const message = String(error?.message ?? error).slice(0, 1000)
  let outcome
  if (!retryable) outcome = { status: 'failed' }
  else if (job.attempts >= job.maxAttempts) outcome = { status: 'dead' }
  else outcome = { status: 'queued', runAt: new Date(now.getTime() + retryDelayMs(job.attempts)) }

  const event = outcome.status === 'queued' ? 'retry' : outcome.status
  const note = outcome.status === 'queued' ? `${message} — retry ${job.attempts + 1} of ${job.maxAttempts} at ${outcome.runAt.toISOString()}` : message
  const res = await AutomationJob.updateOne(whileHeld(job, workerId), {
    $set: { status: outcome.status, lastError: message, ...(outcome.runAt ? { runAt: outcome.runAt } : {}) },
    $unset: unlock,
    $push: { history: { at: now, event, message: note } },
  })
  return { ...outcome, saved: res.modifiedCount === 1 }
}

/*
 * Jobs left 'processing' by a worker that stopped (crash, kill, server
 * restart) longer ago than JOB_LOCK_MINUTES: back to the queue, or dead if
 * that was their last attempt. → the jobs changed, with their new status.
 */
export async function recoverStale(now = new Date()) {
  const cutoff = new Date(now.getTime() - env.JOB_LOCK_MINUTES * 60 * 1000)
  const stale = await AutomationJob.find({ status: 'processing', lockedAt: { $lt: cutoff } }).limit(100)
  const changed = []
  for (const job of stale) {
    const dead = job.attempts >= job.maxAttempts
    const message = dead ? 'The worker stopped during the last attempt' : `The worker stopped before finishing (lock held by ${job.lockedBy} expired)`
    const res = await AutomationJob.updateOne(
      { _id: job._id, status: 'processing', lockedAt: job.lockedAt },
      {
        $set: { status: dead ? 'dead' : 'queued', runAt: now, lastError: message },
        $unset: unlock,
        $push: { history: { at: now, event: dead ? 'dead' : 'recovered', message } },
      },
    )
    if (res.modifiedCount === 1) changed.push({ job, status: dead ? 'dead' : 'queued' })
  }
  return changed
}

/*
 * Puts failed or dead jobs back in the queue (after fixing their cause),
 * with a fresh set of attempts. filter: { leadId } or { _id } or { type }.
 * → how many were requeued.
 */
export async function requeue(filter, { note = 'requeued by an admin' } = {}) {
  const now = new Date()
  const res = await AutomationJob.updateMany(
    { ...filter, status: { $in: ['failed', 'dead'] } },
    { $set: { status: 'queued', runAt: now, attempts: 0 }, $push: { history: { at: now, event: 'requeued', message: note } } },
  )
  return res.modifiedCount
}

// Jobs waiting or running — for health checks and the dashboard
export const pendingJobCount = () => AutomationJob.countDocuments({ status: { $in: ['queued', 'processing'] } })

/*
 * How the queue is doing — counts only, no customer data.
 * → { counts: { 'audit-report': { queued, processing, … }, … }, oldestDueSeconds, stuck, recentProblems: [...] }
 */
export async function queueSummary(now = new Date()) {
  const rows = await AutomationJob.aggregate([{ $group: { _id: { type: '$type', status: '$status' }, n: { $sum: 1 } } }])
  const counts = Object.fromEntries(JOB_TYPES.map((t) => [t, Object.fromEntries(JOB_STATUS.map((s) => [s, 0]))]))
  for (const r of rows) if (counts[r._id.type]) counts[r._id.type][r._id.status] = r.n

  const oldestDue = await AutomationJob.findOne({ status: 'queued', runAt: { $lte: now } }, { runAt: 1 }).sort({ runAt: 1 }).lean()
  const stuck = await AutomationJob.countDocuments({ status: 'processing', lockedAt: { $lt: new Date(now.getTime() - env.JOB_LOCK_MINUTES * 60 * 1000) } })
  const recentProblems = await AutomationJob.find(
    { status: { $in: ['failed', 'dead'] } },
    { _id: 1, type: 1, leadId: 1, status: 1, attempts: 1, lastError: 1, updatedAt: 1 },
  )
    .sort({ updatedAt: -1 })
    .limit(20)
    .lean()

  return {
    counts,
    // How long the oldest due job has waited: a big number means no worker is running
    oldestDueSeconds: oldestDue ? Math.round((now - oldestDue.runAt) / 1000) : 0,
    stuck,
    recentProblems: recentProblems.map((j) => ({ jobId: String(j._id), type: j.type, leadId: j.leadId, status: j.status, attempts: j.attempts, lastError: j.lastError, at: j.updatedAt })),
  }
}
