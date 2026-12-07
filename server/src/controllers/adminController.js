/*
 * Admin APIs (ADMIN_API_KEY). Every reply: { success: true, data }.
 *   GET  /api/leads                       leads, newest first, with filters and pages (see services/adminService.js)
 *   GET  /api/leads/:id                   one lead: its answers, PDFs, emails and jobs
 *   GET  /api/leads/:id/activity          one timeline of everything that happened to it
 *   POST /api/leads/:id/resend-email      send its report email again (controllers/emailController.js)
 *   GET  /api/automation/stats            totals for the matching leads
 *   GET  /api/automation/jobs             the queue's jobs (?status=dead&type=audit-report&leadId=…)
 *   POST /api/automation/jobs/:id/retry   put a failed or dead job back in the queue
 */
import mongoose from 'mongoose'

import { requeue } from '../queues/automationQueue.js'
import { automationStats, jobListQuery, leadActivity, leadDetail, leadListQuery, listJobs, listLeads, parseQuery, statsQuery } from '../services/adminService.js'
import { ApiError } from '../utils/apiError.js'
import { findLeadParam } from './reportController.js'

const noStore = (res) => res.set('Cache-Control', 'private, no-store')

export async function getLeads(req, res) {
  const data = await listLeads(parseQuery(leadListQuery, req.query))
  noStore(res).json({ success: true, data })
}

export async function getLead(req, res) {
  const lead = await findLeadParam(req.params.id)
  noStore(res).json({ success: true, data: await leadDetail(lead) })
}

export async function getLeadActivity(req, res) {
  const lead = await findLeadParam(req.params.id)
  noStore(res).json({ success: true, data: { leadId: lead.leadId, items: await leadActivity(lead) } })
}

export async function getStats(req, res) {
  noStore(res).json({ success: true, data: await automationStats(parseQuery(statsQuery, req.query)) })
}

export async function getJobs(req, res) {
  noStore(res).json({ success: true, data: await listJobs(parseQuery(jobListQuery, req.query)) })
}

export async function retryJob(req, res) {
  const { id } = req.params
  if (!mongoose.isValidObjectId(id) || !/^[a-f0-9]{24}$/i.test(id)) throw new ApiError(400, 'INVALID_JOB_ID', 'Use a job id from GET /api/automation/jobs')
  const n = await requeue({ _id: new mongoose.Types.ObjectId(id) })
  if (!n) throw new ApiError(409, 'NOT_RETRYABLE', 'Only a failed or dead job can be retried (or there is no such job)')
  res.json({ success: true, message: 'Job put back in the queue', data: { jobId: id } })
}
