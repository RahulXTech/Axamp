/*
 * Entry file for Hostinger's Node.js hosting (hPanel → Node.js app → entry file).
 *
 * Hostinger starts one file with plain `node`, so this does what the npm
 * scripts do with flags: it loads the import hook (src/register.js), starts
 * the API (src/index.js), and runs the background worker in the same process.
 *
 * Why the worker runs here and not from cron: the app's settings (database,
 * Resend key …) are only given to this process. Jobs live in MongoDB, so when
 * Hostinger stops an idle app nothing is lost: the next request (a new lead,
 * or the keep-alive cron calling /api/health) starts it again and the worker
 * carries on. Several copies running at once are safe: each job is claimed
 * by one worker only.
 *
 * No top-level await here: Hostinger loads this file with require(), which
 * refuses a module that awaits at the top level.
 */
import './src/register.js'

const RESTART_MS = 15_000

async function main() {
  await import('./src/index.js')

  const { runWorker, newWorkerId } = await import('./src/worker/worker.js')
  const { logger } = await import('./src/utils/logger.js')

  const stop = new AbortController()
  process.on('SIGTERM', () => stop.abort())
  process.on('SIGINT', () => stop.abort())
  const workerId = newWorkerId()

  // The worker only returns when asked to stop; if the database drops, wait and start it again
  while (!stop.signal.aborted) {
    try {
      logger.info('Worker started', { workerId, mode: 'in the API process' })
      await runWorker({ signal: stop.signal, workerId })
    } catch (err) {
      logger.error('Worker stopped unexpectedly, restarting', { workerId, err })
      await new Promise((resolve) => setTimeout(resolve, RESTART_MS))
    }
  }
}

main().catch((err) => {
  console.error('Could not start', err)
  process.exit(1)
})
