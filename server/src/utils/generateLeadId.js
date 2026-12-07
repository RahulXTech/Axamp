import { Counter } from '../models/Counter.js'

/*
 * The next Lead ID: AXL-000001, AXL-000002 … — short enough to read out
 * on a call and to put in a PDF file name. The counter is bumped
 * atomically, so two leads at the same moment never share a number.
 * (A number can be skipped when a duplicate request is caught at the
 * last moment — IDs are unique, not guaranteed gap-free.)
 */
export const LEAD_ID_PREFIX = 'AXL-'

export async function generateLeadId() {
  const { seq } = await Counter.findOneAndUpdate({ _id: 'leadId' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' })
  return `${LEAD_ID_PREFIX}${String(seq).padStart(6, '0')}`
}
