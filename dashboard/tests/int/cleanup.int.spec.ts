import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload } from 'payload'
import { expect, it } from 'vitest'

it('cleanup deletes expired sessions and keeps live ones', async () => {
  const payload = await getPayload({ config })
  const { drizzle } = payload.db
  await payload.delete({ collection: 'users', where: { id: { exists: true } } })
  const data = {
    email: 'a@example.com',
    name: 'A',
    password: 'correct horse',
    role: 'admin' as const,
  }
  await payload.create({ collection: 'users', data })
  await payload.login({ collection: 'users', data })
  await drizzle.execute(sql`update users_sessions set expires_at = now() - interval '1 hour'`)
  await drizzle.execute(
    sql`insert into users_sessions (_order, _parent_id, id, expires_at)
        select 2, _parent_id, 'live', now() + interval '1 hour' from users_sessions`,
  )

  await payload.jobs.queue({ task: 'cleanup', input: {} })
  await payload.jobs.run()

  const { rows } = await drizzle.execute(sql`select id from users_sessions`)
  expect(rows).toEqual([{ id: 'live' }])
  await payload.destroy()
})
