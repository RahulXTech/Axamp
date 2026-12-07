import mongoose from 'mongoose'

import { JOB_STATUS, JOB_TYPES } from './statuses.js'

const { Schema } = mongoose

/*
 * A unit of background work for a lead — the MongoDB-backed queue
 * (queues/automationQueue.js). The worker (worker/worker.js) runs them,
 * with retries, exponential backoff and lock recovery.
 *
 * `uniqueKey` (type + lead) makes a second job for the same work impossible,
 * even when two requests race.
 */
const jobSchema = new Schema(
  {
    type: { type: String, enum: JOB_TYPES, required: true },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
    leadId: { type: String, required: true },
    uniqueKey: { type: String, required: true },

    status: { type: String, enum: JOB_STATUS, default: 'queued' },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 8 }, // enqueue() sets JOB_MAX_ATTEMPTS
    // Not picked up before this time (backoff between retries)
    runAt: { type: Date, default: () => new Date() },

    // Which worker holds it, and since when (a crashed worker's lock expires)
    lockedBy: String,
    lockedAt: Date,

    lastError: String,
    completedAt: Date,
    history: [
      {
        _id: false,
        at: { type: Date, default: () => new Date() },
        event: String, // queued, started, retry, completed, failed, dead …
        message: String,
      },
    ],
  },
  { timestamps: true, collection: 'automationJobs' },
)

jobSchema.index({ uniqueKey: 1 }, { unique: true })
// The worker's "next job" query
jobSchema.index({ status: 1, runAt: 1 })
jobSchema.index({ lead: 1 })
jobSchema.index({ leadId: 1 })
jobSchema.index({ createdAt: -1 })

export const AutomationJob = mongoose.models.AutomationJob ?? mongoose.model('AutomationJob', jobSchema)
