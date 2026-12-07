// Shared status values, so the models, services and (later) the dashboard agree.

// Each automation step on a lead (lead.automation.*)
export const STEP_STATUS = [
  'pending', // waiting for the worker
  'processing',
  'completed',
  'failed', // gave up after retries — see lastError
  'skipped', // deliberately not done (e.g. audit answers missing)
  'not_required', // never applies to this lead (e.g. no PDF for a contact enquiry)
  'legacy', // done by the old path — the website's contact.php still writes the Google Sheet
]

export const LEAD_KINDS = ['audit', 'contact']

export const JOB_TYPES = ['audit-report', 'sheets-sync']
export const JOB_STATUS = ['queued', 'processing', 'completed', 'failed', 'dead']

export const REPORT_STATUS = ['pending', 'generated', 'failed']

// Ordered by how far an email got; webhooks only move it forwards (bounced / complained / failed always win)
export const EMAIL_STATUS = [
  'queued',
  'sent',
  'delivery_delayed',
  'delivered',
  'opened',
  'clicked',
  'bounced',
  'complained',
  'failed',
  'suppressed',
]
