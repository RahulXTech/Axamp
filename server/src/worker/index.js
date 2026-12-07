/*
 * Starts the background worker.
 *
 *   npm run worker:once   work through the due jobs, then exit — run this from cron every minute
 *                         (on Hostinger: hPanel → Advanced → Cron Jobs, see docs in server/README.md)
 *   npm run worker        keep running and poll for jobs (a host with a process manager)
 *
 * The last line printed is a one-line summary, so a cron log shows what each run did.
 * Exit code 1 only when the worker itself could not run (database unreachable, bad settings);
 * failed jobs are recorded in the database and exit 0.
 */
import { env } from '../config/environment.js'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { logger } from '../utils/logger.js'
import { newWorkerId, runWorker } from './worker.js'

const once = process.argv.includes('--once')
const stop = new AbortController()
let signals = 0

function onSignal(signal) {
  signals += 1
  if (signals > 1) {
    logger.warn('Stopping now', { signal })
    process.exit(1)
  }
  logger.info('Stopping after the job in hand (send again to stop now)', { signal })
  stop.abort()
}
process.on('SIGTERM', () => onSignal('SIGTERM'))
process.on('SIGINT', () => onSignal('SIGINT'))

async function main() {
  const workerId = newWorkerId()
  await connectDatabase(env.MONGODB_URI)
  logger.info('Worker started', { workerId, mode: once ? 'once' : 'always-on', emailMode: env.EMAIL_MODE, sheets: env.SHEETS_SYNC_ENABLED })
  const stats = await runWorker({ once, signal: stop.signal, workerId })
  await disconnectDatabase().catch(() => {})
  logger.info('Worker finished', { workerId, ...stats })
}

main()
  .then(() => process.exit(0))
  .catch(async (err) => {
    logger.error('Worker could not run', { err })
    await disconnectDatabase().catch(() => {})
    process.exit(1)
  })
