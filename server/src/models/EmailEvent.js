import mongoose from 'mongoose'

const { Schema } = mongoose

/*
 * Every Resend webhook event, kept as history (Phase 5).
 * `eventId` is the webhook's own id (svix-id header): Resend can deliver
 * the same event more than once, and the unique index makes the second
 * copy a no-op.
 *
 * Note: an "opened" event means the tracking image loaded. Apple Mail
 * Privacy Protection and some company mail scanners load it automatically,
 * so it is a signal, not proof that a person read the email.
 */
const emailEventSchema = new Schema(
  {
    eventId: { type: String, required: true },
    type: { type: String, required: true }, // email.sent, email.delivered, email.opened …
    providerMessageId: { type: String, required: true },
    emailLog: { type: Schema.Types.ObjectId, ref: 'EmailLog' },
    lead: { type: Schema.Types.ObjectId, ref: 'Lead' },
    leadId: String,
    occurredAt: { type: Date, required: true },
    receivedAt: { type: Date, default: () => new Date() },
    // Extra detail Resend sends (bounce reason, clicked link …)
    data: { type: Schema.Types.Mixed },
    // Applying the event to the email log: started (a second copy arriving meanwhile waits) and done
    processingAt: Date,
    processedAt: Date,
  },
  { collection: 'emailEvents' },
)

emailEventSchema.index({ eventId: 1 }, { unique: true })
emailEventSchema.index({ providerMessageId: 1, occurredAt: 1 })
emailEventSchema.index({ lead: 1, occurredAt: -1 })
emailEventSchema.index({ type: 1, occurredAt: -1 })

export const EmailEvent = mongoose.models.EmailEvent ?? mongoose.model('EmailEvent', emailEventSchema)
