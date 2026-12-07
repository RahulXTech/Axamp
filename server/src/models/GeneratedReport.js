import mongoose from 'mongoose'

import { REPORT_STATUS } from './statuses.js'

const { Schema } = mongoose

/*
 * A personalised PDF made for a lead (Phase 2).
 * The PDF itself lives in private storage; only a reference is kept here —
 * never a server path that is shown to anyone, and never a public URL.
 */
const reportSchema = new Schema(
  {
    lead: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
    leadId: { type: String, required: true },
    templateVersion: { type: String, required: true },
    fileName: String, // e.g. Navdeep_Thakral_LeadLeakageAudit_AXL-000123.pdf
    storage: {
      driver: String, // 'local' (private folder) or e.g. 's3'
      key: String, // location inside that storage
    },
    sizeBytes: Number,
    sha256: String,
    status: { type: String, enum: REPORT_STATUS, default: 'pending' },
    error: String,
    generatedAt: Date,
  },
  { timestamps: true, collection: 'generatedReports' },
)

reportSchema.index({ lead: 1, createdAt: -1 })
reportSchema.index({ leadId: 1 })
reportSchema.index({ status: 1, createdAt: -1 })

export const GeneratedReport = mongoose.models.GeneratedReport ?? mongoose.model('GeneratedReport', reportSchema)
