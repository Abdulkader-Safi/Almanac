import { sql } from '@payloadcms/db-postgres'
import type { TaskConfig } from 'payload'

/** Daily. */
export const cleanup: TaskConfig<'cleanup'> = {
  slug: 'cleanup',
  schedule: [{ cron: '30 1 * * *', queue: 'default' }],
  retries: 2,
  handler: async ({ req }) => {
    const { drizzle } = req.payload.db
    await drizzle.execute(sql`delete from users_sessions where expires_at < now()`)
    await drizzle.execute(sql`delete from oauth_codes where expires_at < now() - interval '1 day'`)
    await drizzle.execute(
      sql`delete from oauth_tokens
          where least(expires_at, revoked_at) < now() - interval '7 days'`,
    )
    await drizzle.execute(
      sql`delete from sync_runs
          where created_at < now() - interval '90 days' and status in ('done', 'failed')`,
    )
    // Anyone can register an app. One that nobody signed in through is noise after a day.
    await drizzle.execute(
      sql`delete from oauth_clients c
          where last_used_at is null and created_at < now() - interval '1 day'
            and not exists (select 1 from oauth_codes where client_id = c.id)
            and not exists (select 1 from oauth_tokens where client_id = c.id)`,
    )
    return { output: {} }
  },
}
