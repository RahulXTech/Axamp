import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'

import { connectDatabase, disconnectDatabase } from '../../src/config/database.js'

let mongod

// A fresh in-memory MongoDB for the test file, with every index built the way start-up builds them
export async function startDb() {
  mongod = await MongoMemoryServer.create()
  await connectDatabase(mongod.getUri('axamp-test'))
}

export async function stopDb() {
  await disconnectDatabase()
  await mongod?.stop()
}

export async function clearDb() {
  const { collections } = mongoose.connection
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})))
}
