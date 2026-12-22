import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import type { GscRow as Saved } from '@/payload-types'

type Dimensions = Partial<Pick<Saved, 'query' | 'page' | 'country' | 'device'>>
export type GscRow = Omit<Saved, 'id' | 'property' | keyof Dimensions> &
  Dimensions & { property: number }

const BATCH = 2_000 // Postgres takes at most 65,535 values in one statement

/** Saves rows, and overwrites the numbers of rows that are already there. */
export async function saveGscRows(
  db: Pick<Payload['db']['drizzle'], 'insert'>,
  tables: Payload['db']['tables'],
  rows: GscRow[],
) {
  const t = tables.gsc_rows
  for (let i = 0; i < rows.length; i += BATCH) {
    await db
      .insert(t)
      .values(rows.slice(i, i + BATCH))
      .onConflictDoUpdate({
        target: [t.property, t.searchType, t.dataset, t.date, t.rowKey],
        set: {
          clicks: sql`excluded.clicks`,
          impressions: sql`excluded.impressions`,
          ctr: sql`excluded.ctr`,
          position: sql`excluded.position`,
        },
      })
  }
}
