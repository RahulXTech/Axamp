// Collections, indexes, Lead IDs and the queue's duplicate protection
import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { models, AutomationJob, EmailEvent, EmailLog, Lead } from '../src/models/index.js'
import { enqueue } from '../src/queues/automationQueue.js'
import { generateLeadId } from '../src/utils/generateLeadId.js'
import { clearDb, startDb, stopDb } from './helpers/db.js'

beforeAll(startDb)
afterAll(stopDb)
beforeEach(clearDb)

const indexKeys = async (model) => (await model.collection.indexes()).map((i) => JSON.stringify(i.key))

describe('collections and indexes', () => {
  it('uses the agreed collection names', () => {
    expect(models.map((m) => m.collection.collectionName).sort()).toEqual(
      ['automationJobs', 'counters', 'emailEvents', 'emailLogs', 'generatedReports', 'leads'].sort(),
    )
  })

  it('builds the lookup indexes', async () => {
    expect(await indexKeys(Lead)).toEqual(
      expect.arrayContaining(['{"leadId":1}', '{"email":1}', '{"createdAt":-1}', '{"idempotencyKey":1}', '{"dedupeKey":1}', '{"automation.emailStatus":1,"createdAt":-1}']),
    )
    expect(await indexKeys(AutomationJob)).toEqual(expect.arrayContaining(['{"uniqueKey":1}', '{"status":1,"runAt":1}']))
    expect(await indexKeys(EmailLog)).toEqual(expect.arrayContaining(['{"providerMessageId":1}', '{"idempotencyKey":1}']))
    expect(await indexKeys(EmailEvent)).toEqual(expect.arrayContaining(['{"eventId":1}', '{"providerMessageId":1,"occurredAt":1}']))
  })

  it('never drops an index someone added by hand when start-up builds indexes', async () => {
    await Lead.collection.createIndex({ business: 1 }, { name: 'manual_business' })
    await Promise.all(models.map((m) => m.createIndexes()))
    expect((await Lead.collection.indexes()).map((i) => i.name)).toContain('manual_business')
  })
})

describe('Lead IDs', () => {
  it('are sequential and unique, even when made at the same moment', async () => {
    const ids = await Promise.all(Array.from({ length: 25 }, generateLeadId))
    expect(new Set(ids).size).toBe(25)
    expect(ids.every((id) => /^AXL-\d{6}$/.test(id))).toBe(true)
    expect(ids.map((id) => Number(id.slice(4))).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
  })
})

describe('queue', () => {
  it('makes one job per type and lead, however often it is asked', async () => {
    const lead = { _id: new mongoose.Types.ObjectId(), leadId: 'AXL-000001' }
    const results = await Promise.all(Array.from({ length: 5 }, () => enqueue('audit-report', lead)))
    expect(results.filter((r) => r.created)).toHaveLength(1)
    expect(new Set(results.map((r) => String(r.job._id))).size).toBe(1)
    expect(await AutomationJob.countDocuments()).toBe(1)
  })
})

describe('email tracking constraints (used from Phase 3)', () => {
  it('stores a webhook event only once', async () => {
    const event = { eventId: 'msg_1', type: 'email.delivered', providerMessageId: 're_1', occurredAt: new Date() }
    await EmailEvent.create(event)
    await expect(EmailEvent.create(event)).rejects.toMatchObject({ code: 11000 })
  })

  it('allows many emails without a provider id yet, but never two with the same one', async () => {
    const base = { lead: new mongoose.Types.ObjectId(), leadId: 'AXL-000001', template: 'audit-report', to: 'a@example.com' }
    await EmailLog.create({ ...base, idempotencyKey: 'k1' })
    await EmailLog.create({ ...base, idempotencyKey: 'k2' })
    await EmailLog.create({ ...base, idempotencyKey: 'k3', providerMessageId: 're_1' })
    await expect(EmailLog.create({ ...base, idempotencyKey: 'k4', providerMessageId: 're_1' })).rejects.toMatchObject({ code: 11000 })
    await expect(EmailLog.create({ ...base, idempotencyKey: 'k1' })).rejects.toMatchObject({ code: 11000 })
  })
})
