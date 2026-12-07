import { AutomationJob } from './AutomationJob.js'
import { Counter } from './Counter.js'
import { EmailEvent } from './EmailEvent.js'
import { EmailLog } from './EmailLog.js'
import { GeneratedReport } from './GeneratedReport.js'
import { Lead } from './Lead.js'

export { AutomationJob, Counter, EmailEvent, EmailLog, GeneratedReport, Lead }

// Every model, so start-up can make sure their indexes exist
export const models = [Lead, AutomationJob, GeneratedReport, EmailLog, EmailEvent, Counter]
