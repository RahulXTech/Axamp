/*
 * The background worker: takes due jobs from the queue one at a time and
 * runs them (worker/jobs.js).
 *
 * Two ways to run it (worker/index.js):
 *  - once: what Hostinger's cron runs every minute. Works through the due
 *    jobs, stops taking new ones after WORKER_MAX_RUN_SECONDS, then exits.
 *    Nothing has to stay running, so nothing can silently die.
 *  - always on: for a host with a process manager; polls every
 *    WORKER_POLL_SECONDS.
 * Both can run at the same time on several machines: claiming a job is
 * atomic, so each job runs in one place.
 *
 * Failures: a temporary one goes back in the queue with a growing delay; a
 * permanent one (or the last attempt) is recorded on the job and the lead.
 * Stopping (SIGTERM / Ctrl+C) lets the job in hand finish first; a worker
 * killed outright leaves its job locked, and the next worker takes it over
 * once the lock expires (JOB_LOCK_MINUTES).
 */
import os from 'node:os'
import crypto from 'node:crypto'

import { env } from '../config/environment.js'
import { Lead } from '../models/Lead.js'
import { claimNext, completeJob, failJob, recoverStale } from '../queues/automationQueue.js'
import { logger } from '../utils/logger.js'
import { handlers as defaultHandlers, JobError, stepOf } from './jobs.js'

export const newWorkerId = () => `${os.hostname()}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`

const RECOVER_EVERY_MS = 60_000

// Resolves after ms, or straight away when the signal fires
const pause = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve()
    const t = setTimeout(done, ms)
    function done() {
      clearTimeout(t)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    signal?.addEventListener('abort', done, { once: true })
  })

// A job that hangs (it shouldn't: every network call has its own timeout) is given up well before its lock expires
function withTimeout(promise, ms) {
  let t
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      t = setTimeout(() => reject(new JobError(`The job took longer than ${Math.round(ms / 1000)} seconds`, { retryable: true })), ms)
    }),
  ]).finally(() => clearTimeout(t))
}

// Mark the lead's step for what happened to the job: waiting for a retry, or failed for good
async function recordOnLead(lead, step, status, note) {
  if (!lead || !step) return
  await Lead.updateOne(
    { _id: lead._id },
    { $set: { [`automation.${step}Status`]: status, 'automation.lastError': note.slice(0, 1000), 'automation.updatedAt': new Date() } },
  ).catch((err) => logger.error('Could not update the lead after a job failure', { leadId: lead.leadId, err }))
}

const when = (d) => d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'

/* One job, start to end → 'completed' | 'retry' | 'failed' | 'dead' | 'lost' */
export async function runJob(job, workerId, handlers = defaultHandlers) {
  const started = Date.now()
  const ctx = { jobId: String(job._id), type: job.type, leadId: job.leadId, attempt: job.attempts }
  let lead
  try {
    const handler = handlers[job.type]
    if (!handler) throw new JobError(`No handler for job type "${job.type}"`, { retryable: false })
    lead = await Lead.findById(job.lead)
    if (!lead) throw new JobError('The lead no longer exists', { retryable: false })

    const note = await withTimeout(handler(lead, job), (env.JOB_LOCK_MINUTES * 60 * 1000) / 2)
    const held = await completeJob(job, workerId, note)
    logger.info('Job completed', { ...ctx, ms: Date.now() - started, note })
    return held ? 'completed' : 'lost'
  } catch (err) {
    const retryable = err instanceof JobError ? err.retryable : true
    const step = err instanceof JobError && err.step ? err.step : stepOf(job.type, lead)
    const outcome = await failJob(job, workerId, err, { retryable })
    if (!outcome.saved) {
      logger.warn('Job lock lost before it finished (another worker took it over)', ctx)
      return 'lost'
    }
    if (outcome.status === 'queued') {
      await recordOnLead(lead, step, 'pending', `${err.message} — retrying at ${when(outcome.runAt)} (attempt ${job.attempts + 1} of ${job.maxAttempts})`)
      logger.warn('Job failed, will retry', { ...ctx, err: err.message, retryAt: outcome.runAt })
      return 'retry'
    }
    const why = outcome.status === 'dead' ? `${err.message} — gave up after ${job.attempts} attempts` : err.message
    await recordOnLead(lead, step, 'failed', why)
    logger.error('Job failed', { ...ctx, status: outcome.status, err })
    return outcome.status
  }
}

// Jobs whose worker stopped: back in the queue, or failed on the lead when it was their last attempt
async function recover() {
  const changed = await recoverStale()
  for (const { job, status } of changed) {
    logger.warn('Recovered a job left by a stopped worker', { jobId: String(job._id), type: job.type, leadId: job.leadId, status })
    if (status === 'dead') {
      const lead = await Lead.findById(job.lead)
      await recordOnLead(lead, stepOf(job.type, lead), 'failed', `The worker stopped during the last attempt (${job.attempts} of ${job.maxAttempts})`)
    }
  }
  return changed.length
}

/*
 * once:      exit when nothing is due, or after maxRunMs
 * signal:    an AbortSignal — stop after the job in hand
 * → { processed, completed, retry, failed, dead, lost, recovered, ms }
 */
export async function runWorker({
  once = false,
  maxRunMs = env.WORKER_MAX_RUN_SECONDS * 1000,
  pollMs = env.WORKER_POLL_SECONDS * 1000,
  signal,
  handlers = defaultHandlers,
  workerId = newWorkerId(),
} = {}) {
  const started = Date.now()
  const stats = { processed: 0, completed: 0, retry: 0, failed: 0, dead: 0, lost: 0, recovered: 0 }
  let lastRecover = 0

  while (!signal?.aborted) {
    if (once && Date.now() - started >= maxRunMs) break
    if (Date.now() - lastRecover >= RECOVER_EVERY_MS) {
      stats.recovered += await recover()
      lastRecover = Date.now()
    }
    const job = await claimNext(workerId)
    if (!job) {
      if (once) break
      await pause(pollMs, signal)
      continue
    }
    stats[await runJob(job, workerId, handlers)] += 1
    stats.processed += 1
  }
  return { ...stats, ms: Date.now() - started }
}
