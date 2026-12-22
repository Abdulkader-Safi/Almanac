import { sql } from '@payloadcms/db-postgres'
import type { TaskConfig } from 'payload'

/** Daily. M3 adds dead OAuth codes and tokens, M6 adds sync-runs older than 90 days. */
export const cleanup: TaskConfig<'cleanup'> = {
  slug: 'cleanup',
  schedule: [{ cron: '30 1 * * *', queue: 'default' }],
  retries: 2,
  handler: async ({ req }) => {
    await req.payload.db.drizzle.execute(sql`delete from users_sessions where expires_at < now()`)
    return { output: {} }
  },
}
