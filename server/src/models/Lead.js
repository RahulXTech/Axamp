import mongoose from 'mongoose'

import { EMAIL_STATUS, LEAD_KINDS, STEP_STATUS } from './statuses.js'

const { Schema } = mongoose

/*
 * One website enquiry — the source of truth.
 *
 * Every field the website forms send is kept as sent (trimmed and
 * length-capped the same way the existing /api/contact does):
 *   Contact page:  name, phone, email, business, industry, needs, budget, method, message
 *   Get Audit ("Find the reason"):  name, email, phone, industry, source,
 *                  report (the sections the Google Sheet gets), message ("Report link: …")
 * For an audit lead the answers are also read from the report link and
 * the numbers worked out again with the website's own maths (`audit`).
 */

const choice = new Schema({ id: String, label: String }, { _id: false })

const auditSchema = new Schema(
  {
    // false when the report link is missing or its answers don't add up — no PDF is made then
    valid: { type: Boolean, required: true },
    invalidReason: String,
    reportUrl: String,
    // The link's query string, as the website wrote it (toQuery in src/data/packageBuilder.js)
    query: String,
    answers: {
      category: choice, // Who are you?
      project: choice, // What type of project is it?
      ticket: choice, // What's the ticket size?
      platform: choice, // What's your preferred platform for leads?
      leads: { id: String, label: String, perDay: Number, plus: Boolean }, // How many leads per day?
    },
    // Out of 100 leads, how many dropped at each funnel question
    funnel: [{ _id: false, stepId: String, question: String, dropped: Number, remaining: Number }],
    // true when a funnel answer in the link wasn't one of the options and was replaced by the middle one
    funnelAdjusted: Boolean,
    numbers: {
      cpl: Number,
      leadsPerMonth: Number,
      adSpend: Number,
      siteVisits: Number,
      costPerVisit: Number,
      leadLoss: Number,
      moneyLoss: Number,
      visitBoost: Number,
      plus: Boolean,
    },
    recommendedPlan: { id: String, name: String, fee: Number, feeWithGst: Number },
  },
  { _id: false },
)

const reportSectionSchema = new Schema(
  {
    title: String,
    // [label, value, note?]
    rows: [[String]],
  },
  { _id: false },
)

const stepFields = (initial) => ({ type: String, enum: STEP_STATUS, default: initial })

const leadSchema = new Schema(
  {
    leadId: { type: String, required: true, unique: true },
    kind: { type: String, enum: LEAD_KINDS, required: true },

    // Contact details
    name: { type: String, required: true },
    email: { type: String, required: true },
    emailNormalized: { type: String, required: true },
    phone: { type: String, required: true },
    phoneDigits: { type: String, required: true },

    // Contact page fields (empty for audit leads)
    business: String,
    industry: String,
    needs: [String],
    budget: String,
    contactMethod: String,
    message: String,

    // Which form sent it, as the form names itself ("contact form" when it doesn't)
    source: { type: String, required: true },

    // The report rows exactly as the form sent them (what the Google Sheet row is built from)
    reportSections: [reportSectionSchema],
    audit: auditSchema,

    // Any other field a form sends in future, kept rather than dropped
    extraFields: { type: Schema.Types.Mixed },

    // When the visitor pressed Submit (as reported by the forwarding server), else when it arrived here
    submittedAt: { type: Date, required: true },
    // When this backend received it (the duplicate window is measured from here)
    receivedAt: { type: Date, required: true },

    request: {
      receivedVia: String, // e.g. 'contact-php', 'node-api', 'direct'
      ip: String,
      userAgent: String,
      referer: String,
    },

    // Retry protection — see services/leadService.js
    idempotencyKey: String,
    dedupeKey: String,

    automation: {
      sheetsStatus: stepFields('pending'),
      pdfStatus: stepFields('pending'),
      emailStatus: stepFields('pending'),
      // How far the latest email got, from Resend's webhooks: sent, delivered, opened, bounced …
      emailDelivery: { type: String, enum: EMAIL_STATUS },
      lastError: String,
      updatedAt: Date,
    },
  },
  { timestamps: true, collection: 'leads' },
)

leadSchema.index({ email: 1 })
leadSchema.index({ emailNormalized: 1, createdAt: -1 })
leadSchema.index({ createdAt: -1 })
leadSchema.index({ kind: 1, createdAt: -1 })
leadSchema.index({ industry: 1, createdAt: -1 })
leadSchema.index({ 'audit.answers.category.id': 1, createdAt: -1 })
leadSchema.index({ 'automation.emailStatus': 1, createdAt: -1 })
leadSchema.index({ 'automation.pdfStatus': 1, createdAt: -1 })
leadSchema.index({ 'automation.sheetsStatus': 1 })
leadSchema.index({ 'automation.emailDelivery': 1, createdAt: -1 })
// Only leads that carry the key take part in the uniqueness check
leadSchema.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } })
leadSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } })

export const Lead = mongoose.models.Lead ?? mongoose.model('Lead', leadSchema)
