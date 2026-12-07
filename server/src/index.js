/*
 * Starts the API:  npm start   (node --import ./src/register.js src/index.js)
 * Connects to MongoDB first, then listens on PORT. On SIGTERM / SIGINT
 * (a host restarting the app) it stops taking requests, lets the ones in
 * flight finish, then closes the database connection.
 */
import { env } from './config/environment.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { createApp } from './app.js'
import { logger } from './utils/logger.js'

async function main() {
  await connectDatabase(env.MONGODB_URI)
  const server = createApp().listen(env.PORT, () => logger.info('API listening', { port: env.PORT, env: env.NODE_ENV }))

  let stopping = false
  const shutdown = (signal) => {
    if (stopping) return
    stopping = true
    logger.info('Shutting down', { signal })
    // Don't hang forever on a stuck connection
    setTimeout(() => process.exit(1), 10_000).unref()
    server.close(async () => {
      await disconnectDatabase().catch(() => {})
      process.exit(0)
    })
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

main().catch((err) => {
  logger.error('API failed to start', { err })
  process.exit(1)
})
