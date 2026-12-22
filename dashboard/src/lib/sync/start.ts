import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { queueBackfill } from './runs'

/** What the worker puts right before its first round. Only one worker runs, so nothing else is busy. */
export async function prepareWorker(payload: Payload) {
  // Payload never frees a job whose worker was killed, and then never schedules that job again.
  await payload.db.drizzle.execute(
    sql`update payload_jobs set processing = false where processing and completed_at is null`,
  )
  // Properties that were on before Almanac could sync.
  const where = { enabled: { equals: true }, backfillStatus: { equals: 'none' } } as const
  for (const collection of ['gsc-properties', 'ga4-properties'] as const) {
    const { docs } = await payload.find({ collection, where, depth: 0, pagination: false })
    for (const property of docs) {
      await queueBackfill({ payload }, property)
      await payload.update({
        collection,
        id: property.id,
        data: { backfillStatus: 'queued', backfillProgress: 0 },
      })
    }
  }
}
