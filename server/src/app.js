import express from 'express'
import helmet from 'helmet'

import { env } from './config/environment.js'
import { databaseState } from './config/database.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'
import { automationRoutes } from './routes/automationRoutes.js'
import { leadRoutes } from './routes/leadRoutes.js'
import { webhookRoutes } from './routes/webhookRoutes.js'

/*
 * The HTTP API. No CORS: browsers never call it directly — the website's
 * own server (contact.php) forwards each lead, so the API key stays
 * server-side.
 */
export function createApp() {
  const app = express()
  app.set('trust proxy', env.TRUST_PROXY)
  app.disable('x-powered-by')
  app.use(helmet())
  // Before the JSON parser: webhook signatures are checked over the raw body
  app.use('/api/webhooks', webhookRoutes)
  app.use(express.json({ limit: '100kb' }))

  // Up or not — no customer data, no settings
  app.get('/api/health', (_req, res) => {
    const database = databaseState()
    const ok = database === 'connected'
    res.status(ok ? 200 : 503).json({ success: ok, data: { status: ok ? 'ok' : 'degraded', database } })
  })

  app.use('/api/leads', leadRoutes)
  app.use('/api/automation', automationRoutes)

  app.use(notFound)
  app.use(errorHandler)
  return app
}
