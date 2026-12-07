/*
 * The MongoDB-backed automation queue (collection: automationJobs).
 *
 * Phase 1: jobs are created. Phase 4 adds the worker that claims them
 * (status + runAt index), retries with exponential backoff, and recovers
 * jobs a crashed worker left locked.
 *
 * One job per (type, lead): the unique `uniqueKey` index turns a second
 * enqueue — a retried request, or two at once — into a no-op that returns
 * the job already there.
 */
import { AutomationJob } from '../models/AutomationJob.js'

const isDuplicateKey = (err) => err?.code === 11000

export async function enqueue(type, lead, { runAt = new Date(), maxAttempts } = {}) {
  const uniqueKey = `${type}:${lead.leadId}`
  try {
    const job = await AutomationJob.create({
      type,
      lead: lead._id,
      leadId: lead.leadId,
      uniqueKey,
      runAt,
      ...(maxAttempts ? { maxAttempts } : {}),
      history: [{ event: 'queued' }],
    })
    return { job, created: true }
  } catch (err) {
    if (!isDuplicateKey(err)) throw err
    return { job: await AutomationJob.findOne({ uniqueKey }), created: false }
  }
}

// Jobs waiting or running — for health checks and, later, the dashboard
export const pendingJobCount = () => AutomationJob.countDocuments({ status: { $in: ['queued', 'processing'] } })
