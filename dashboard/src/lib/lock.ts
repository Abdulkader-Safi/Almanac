import { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'

/** Makes others who ask for the same name wait until this request's transaction ends. */
export async function lock(req: PayloadRequest, name: string) {
  const { db } = req.payload.db.sessions![(await req.transactionID)!]
  await (db as typeof req.payload.db.drizzle).execute(
    sql`select pg_advisory_xact_lock(hashtext(${`almanac:${name}`}))`,
  )
}
