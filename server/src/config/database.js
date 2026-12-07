import mongoose from 'mongoose'

import { logger } from '../utils/logger.js'
import { models } from '../models/index.js'

mongoose.set('strictQuery', true)

/*
 * Connects, then makes sure every index exists.
 * createIndexes() only ever ADDS missing indexes — it never drops an index
 * or touches documents (unlike syncIndexes), so it is safe on a live database.
 */
export async function connectDatabase(uri) {
  if (!uri) throw new Error('MONGODB_URI is not set')
  await mongoose.connect(uri, {
    // Indexes are built below, once, instead of on every model's first use
    autoIndex: false,
    serverSelectionTimeoutMS: 15000,
  })
  await Promise.all(models.map((m) => m.createIndexes()))
  logger.info('MongoDB connected', { db: mongoose.connection.name })
  return mongoose.connection
}

export async function disconnectDatabase() {
  await mongoose.disconnect()
}

export const databaseState = () => ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] ?? 'unknown'
