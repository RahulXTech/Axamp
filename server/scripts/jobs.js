/*
 * The queue at a glance, and putting failed jobs back — no customer details printed.
 *
 *   npm run jobs                        counts per job type and status, how long the oldest due job
 *                                       has waited (a big number means no worker is running), stuck
 *                                       jobs, and the latest failures
 *   npm run jobs -- retry AXL-000123    put that lead's failed / dead jobs back in the queue
 *   npm run jobs -- retry-all           put every failed / dead job back (after fixing the cause)
 */
import { env } from '../src/config/environment.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { queueSummary, requeue } from '../src/queues/automationQueue.js'

const [command, arg] = process.argv.slice(2)

async function main() {
  await connectDatabase(env.MONGODB_URI)
  if (command === 'retry') {
    if (!/^AXL-\d+$/.test(arg ?? '')) throw new Error('Usage: npm run jobs -- retry AXL-000123')
    console.log(`${await requeue({ leadId: arg }, { note: 'requeued from the command line' })} job(s) put back in the queue for ${arg}`)
  } else if (command === 'retry-all') {
    console.log(`${await requeue({}, { note: 'requeued from the command line (retry-all)' })} job(s) put back in the queue`)
  } else if (command) {
    throw new Error(`Unknown command "${command}". Use: (nothing), retry AXL-…, retry-all`)
  } else {
    const s = await queueSummary()
    console.table(s.counts)
    console.log(`Oldest due job has waited: ${s.oldestDueSeconds}s   Stuck (lock expired): ${s.stuck}`)
    if (s.recentProblems.length) console.table(s.recentProblems.map(({ jobId, ...rest }) => ({ ...rest, lastError: rest.lastError?.slice(0, 80) })))
  }
}

main()
  .then(() => disconnectDatabase())
  .catch(async (err) => {
    console.error(err.message)
    await disconnectDatabase().catch(() => {})
    process.exitCode = 1
  })
