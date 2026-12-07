import mongoose from 'mongoose'

import { EMAIL_STATUS } from './statuses.js'

const { Schema } = mongoose

/*
 * One email sent (or attempted) to a lead (Phase 3), updated by Resend
 * webhooks (Phase 5). An accepted API call only means Resend took the
 * email — "delivered" comes later, from a webhook.
 */
const emailLogSchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
    leadId: { type: String, required: true },
    report: { type: Schema.Types.ObjectId, ref: 'GeneratedReport' },

    template: { type: String, required: true }, // e.g. 'audit-report'
    templateVersion: String,
    to: { type: String, required: true },
    from: String,
    replyTo: String,
    bcc: [String],
    subject: String,
    attachments: [{ _id: false, fileName: String, sizeBytes: Number }],

    provider: { type: String, default: 'resend' },
    providerMessageId: String,
    // Sent to Resend as its Idempotency-Key: the same key never sends twice
    idempotencyKey: { type: String, required: true },

    status: { type: String, enum: EMAIL_STATUS, default: 'queued' },
    apiResponse: { type: Schema.Types.Mixed },
    error: String,
    // Permanent failures (bad address …) are not retried
    errorKind: { type: String, enum: ['temporary', 'permanent', null], default: null },
    attempts: { type: Number, default: 0 },

    sentAt: Date,
    deliveredAt: Date,
    firstOpenedAt: Date,
    firstClickedAt: Date,
    bouncedAt: Date,
    complainedAt: Date,
    lastEventAt: Date,
    openCount: { type: Number, default: 0 },
    clickCount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'emailLogs' },
)

emailLogSchema.index({ providerMessageId: 1 }, { unique: true, partialFilterExpression: { providerMessageId: { $type: 'string' } } })
emailLogSchema.index({ idempotencyKey: 1 }, { unique: true })
emailLogSchema.index({ lead: 1, createdAt: -1 })
emailLogSchema.index({ leadId: 1 })
emailLogSchema.index({ status: 1, createdAt: -1 })

export const EmailLog = mongoose.models.EmailLog ?? mongoose.model('EmailLog', emailLogSchema)
