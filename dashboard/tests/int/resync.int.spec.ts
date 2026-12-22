import config from '@payload-config'
import { REST_POST } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'

import { addDays, dateIn, GSC_TIME_ZONE, oldestGscDate } from '@/lib/dates'

import { ga4Property, gscProperty, wipeGoogle } from '../googleStub'

const payload = await getPayload({ config })
const everything = { where: { id: { exists: true } } }
const today = dateIn(GSC_TIME_ZONE)
let admin = { id: 0, token: '' }

beforeAll(async () => {
  await payload.delete({ collection: 'users', ...everything })
  const data = { email: 'boss@example.com', name: 'Boss', password: 'correct horse' }
  const { id } = await payload.create({ collection: 'users', data: { ...data, role: 'admin' } })
  admin = { id, token: (await payload.login({ collection: 'users', data })).token! }
})
beforeEach(async () => {
  await wipeGoogle(payload)
  await payload.db.drizzle.execute('truncate audit_log cascade')
})
afterAll(async () => {
  await payload.delete({ collection: 'users', ...everything })
  await payload.destroy()
})

const post = async (path: string, body?: object, token = admin.token) => {
  const res = await REST_POST(config)(
    new Request(`http://localhost/api/properties/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `JWT ${token}` },
      body: body && JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: ['properties', ...path.split('/')] }) },
  )
  return { status: res.status, ...((await res.json()) as { error?: string; id?: number }) }
}
const runs = async () =>
  (await payload.find({ collection: 'sync-runs', sort: 'id', depth: 0, pagination: false })).docs
const days = (start: string, end: string) => ({ start, end })

it('queues a re-sync once, and says who asked for it', async () => {
  const { id } = await gscProperty(payload)
  const range = days(addDays(today, -30), addDays(today, -20))
  expect((await post(`gsc/${id}/resync`, range)).status).toBe(200)
  expect(await runs()).toMatchObject([
    {
      kind: 'resync',
      status: 'queued',
      dateStart: range.start,
      dateEnd: range.end,
      askedBy: admin.id,
    },
  ])
  expect(await post(`gsc/${id}/resync`, range)).toMatchObject({ status: 409 })
  const { docs } = await payload.find({
    collection: 'audit-log',
    where: { tool: { equals: 'resync' } },
  })
  expect(docs).toHaveLength(1)
  expect(docs[0].args).toEqual(range)
})

it('refuses dates Google has nothing for, properties that are off, and anyone but an admin', async () => {
  const { id } = await gscProperty(payload)
  const path = `gsc/${id}/resync`
  const oldest = oldestGscDate(today)
  for (const range of [
    days(today, addDays(today, -1)),
    days(addDays(oldest, -1), today),
    days(today, addDays(today, 2)),
    days('2026-02-31', today),
    days('nonsense', today),
    {},
  ]) {
    expect(await post(path, range), JSON.stringify(range)).toMatchObject({ status: 400 })
  }
  expect(await post(path)).toMatchObject({ status: 400 })
  expect(await post(path, days(today, today), 'nobody')).toMatchObject({ status: 403 })
  expect(await post(`gsc/${id + 999}/resync`, days(today, today))).toMatchObject({ status: 404 })
  expect(await post(`bing/${id}/resync`, days(today, today))).toMatchObject({ status: 404 })
  await payload.update({ collection: 'gsc-properties', id, data: { enabled: false } })
  expect(await post(path, days(today, today))).toMatchObject({ status: 400 })
  expect(await runs()).toEqual([])

  // Analytics keeps older days than Search Console does.
  const ga4 = await ga4Property(payload)
  expect((await post(`ga4/${ga4.id}/resync`, days('2024-01-01', '2024-01-31'))).status).toBe(200)
})

it('tries again what failed: the backfill, the re-sync, or the days since the last sync', async () => {
  const { id } = await gscProperty(payload)
  const collection = 'gsc-properties'
  const fail = async () => {
    await payload.update({
      collection: 'sync-runs',
      where: { status: { equals: 'queued' } },
      data: { status: 'failed' },
    })
    return (await runs()).at(-1)!
  }
  const lastSyncAt = new Date(Date.now() - 20 * 24 * 60 * 60_000).toISOString()

  await payload.update({ collection, id, data: { backfillStatus: 'failed' } })
  expect((await post(`gsc/${id}/retry`)).status).toBe(200)
  expect(await payload.findByID({ collection, id })).toMatchObject({ backfillStatus: 'queued' })
  expect(await fail()).toMatchObject({ kind: 'backfill', askedBy: admin.id })

  await payload.update({ collection, id, data: { backfillStatus: 'done', lastSyncAt } })
  await payload.delete({ collection: 'sync-runs', ...everything })
  expect((await post(`gsc/${id}/retry`)).status).toBe(200)
  const since = dateIn(GSC_TIME_ZONE, new Date(lastSyncAt))
  expect(await fail()).toMatchObject({
    kind: 'resync',
    dateStart: addDays(since, -9),
    dateEnd: today,
  })

  await payload.delete({ collection: 'sync-runs', ...everything })
  const range = days(addDays(today, -90), addDays(today, -80))
  await post(`gsc/${id}/resync`, range)
  await fail()
  expect((await post(`gsc/${id}/retry`)).status).toBe(200)
  expect(await fail()).toMatchObject({ dateStart: range.start, dateEnd: range.end })
})
