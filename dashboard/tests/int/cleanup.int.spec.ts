import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload } from 'payload'
import { afterAll, beforeEach, expect, it } from 'vitest'

const payload = await getPayload({ config })
const { drizzle } = payload.db
const everything = { where: { id: { exists: true } } }
const user = {
  email: 'a@example.com',
  name: 'A',
  password: 'correct horse',
  role: 'admin' as const,
}
const run = async () => {
  await payload.jobs.queue({ task: 'cleanup', input: {} })
  await payload.jobs.run()
}

beforeEach(async () => {
  await payload.delete({ collection: 'users', ...everything })
  await payload.delete({ collection: 'oauth-clients', ...everything })
})
afterAll(() => payload.destroy())

it('cleanup deletes expired sessions and keeps live ones', async () => {
  await payload.create({ collection: 'users', data: user })
  await payload.login({ collection: 'users', data: user })
  await drizzle.execute(sql`update users_sessions set expires_at = now() - interval '1 hour'`)
  await drizzle.execute(
    sql`insert into users_sessions (_order, _parent_id, id, expires_at)
        select 2, _parent_id, 'live', now() + interval '1 hour' from users_sessions`,
  )
  await run()
  const { rows } = await drizzle.execute(sql`select id from users_sessions`)
  expect(rows).toEqual([{ id: 'live' }])
})

it('cleanup deletes dead codes and tokens, and apps nobody signed in through', async () => {
  const { id } = await payload.create({ collection: 'users', data: user })
  const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
  const client = async (clientId: string, lastUsedAt?: string) => {
    const data = { clientId, registration: 'dcr', clientName: clientId, lastUsedAt } as const
    const row = { ...data, redirectUris: ['https://app.example/cb'] }
    return (await payload.create({ collection: 'oauth-clients', data: row })).id
  }
  const used = await client('used', daysFromNow(-40))
  await client('never used')
  await drizzle.execute(sql`update oauth_clients set created_at = now() - interval '2 days'`)
  await client('new')

  for (const [codeHash, days] of Object.entries({ dead: -2, fresh: 0.01 })) {
    const data = { codeHash, client: used, user: id, expiresAt: daysFromNow(days) }
    const rest = { redirectUri: 'x', codeChallenge: 'x', resource: 'x' }
    await payload.create({ collection: 'oauth-codes', data: { ...data, ...rest } })
  }
  const token = (tokenHash: string, expires: number, revoked?: number) => {
    const revokedAt = revoked === undefined ? null : daysFromNow(revoked)
    const data = { tokenHash, type: 'refresh', familyId: 'f', client: used, user: id } as const
    const expiresAt = daysFromNow(expires)
    return payload.create({ collection: 'oauth-tokens', data: { ...data, expiresAt, revokedAt } })
  }
  await token('expired long ago', -8)
  await token('revoked long ago', 20, -8)
  await token('expired', -6)
  await token('revoked', 20, -6)
  await token('live', 20)

  await run()
  const { rows } = await drizzle.execute(sql`
    select client_id as name from oauth_clients
    union all select code_hash from oauth_codes
    union all select token_hash from oauth_tokens`)
  expect(rows.map((row) => row.name).sort()).toEqual(
    ['expired', 'fresh', 'live', 'new', 'revoked', 'used'].sort(),
  )

  // Deleting the user takes their codes and tokens along. The tables can't hold one without a user.
  await payload.delete({ collection: 'users', id })
  expect((await payload.count({ collection: 'oauth-tokens' })).totalDocs).toBe(0)
  expect((await payload.count({ collection: 'oauth-codes' })).totalDocs).toBe(0)
})

it('cleanup deletes sync runs after 90 days', async () => {
  await drizzle.execute(sql`truncate sync_runs`)
  await drizzle.execute(sql`
    insert into sync_runs (source, property_ref, kind, date_start, date_end, status, created_at)
    values ('gsc', 1, 'nightly', '2026-01-01', '2026-01-10', 'done', now() - interval '91 days'),
      ('gsc', 2, 'nightly', '2026-01-01', '2026-01-10', 'done', now() - interval '89 days')`)
  await run()
  const { rows } = await drizzle.execute(sql`select property_ref from sync_runs`)
  expect(rows).toEqual([{ property_ref: 2 }])
})
