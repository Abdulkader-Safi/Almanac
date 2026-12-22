import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'

import { saveGscRows, type GscRow } from '@/db/gscRows'

let payload: Payload
let property: number
const save = (rows: GscRow[]) => saveGscRows(payload.db.drizzle, payload.db.tables, rows)
const saved = async () =>
  (
    await payload.db.drizzle.execute(
      sql`select dataset, date::text, query, page, clicks, impressions, ctr, position from gsc_rows order by id`,
    )
  ).rows
const row = (extra: Partial<GscRow> = {}): GscRow => ({
  property,
  searchType: 'web',
  dataset: 'query_page',
  date: '2026-12-01',
  query: 'cedar',
  page: 'https://cedar.example/',
  clicks: 3,
  impressions: 40,
  ctr: 0.075,
  position: 4.123456789,
  ...extra,
})

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  await payload.db.drizzle.execute(sql`truncate gsc_rows`)
  await payload.delete({ collection: 'gsc-properties', where: { id: { exists: true } } })
  const data = { siteUrl: 'sc-domain:cedar.example', propertyType: 'domain' } as const
  const rest = { enabled: true, backfillStatus: 'none' } as const
  property = (await payload.create({ collection: 'gsc-properties', data: { ...data, ...rest } })).id
})
afterAll(async () => {
  await payload.db.drizzle.execute(sql`truncate gsc_rows`)
  await payload.destroy()
})

it('saves the same rows twice without adding any, and keeps the newest numbers', async () => {
  // More than one batch, so the split is covered too.
  const rows = Array.from({ length: 2_500 }, (_, i) => row({ query: `cedar ${i}` }))
  await save(rows)
  await save(rows.map((r) => ({ ...r, clicks: 5 })))
  const after = await saved()
  expect(after).toHaveLength(2_500)
  expect(after.every((r) => r.clicks === 5)).toBe(true)
  expect(after[0]).toMatchObject({ date: '2026-12-01', impressions: 40, position: 4.123456789 })
})

it('tells rows apart by every part of the key', async () => {
  await save([
    row(),
    row({ date: '2026-12-02' }),
    row({ searchType: 'image' }),
    row({ dataset: 'query', page: undefined }),
    row({ dataset: 'page', query: undefined }),
    row({ dataset: 'total', query: undefined, page: undefined }),
    row({ query: 'cedarhttps://cedar.example/', page: '' }), // the same text, split elsewhere
  ])
  const after = await saved()
  expect(after).toHaveLength(7)
  expect(after[5]).toMatchObject({ dataset: 'total', query: '', page: '' })
})

it('saves a page URL too long for a Postgres index', async () => {
  // Random text, because Postgres would squeeze a repeated letter below its limit.
  const noise = Array.from({ length: 100 }, () => crypto.randomUUID()).join('')
  const long = row({ page: `https://cedar.example/?q=${noise}` })
  await save([long])
  await save([{ ...long, clicks: 9 }])
  expect(await saved()).toEqual([expect.objectContaining({ page: long.page, clicks: 9 })])
})

it.each(['gsc-rows', 'coverage', 'report-cache', 'url-inspections', 'quota-usage'] as const)(
  'keeps %s out of the API, for admins too',
  async (collection) => {
    const user = { id: 1, role: 'admin', collection: 'users' } as never
    const ask = payload.find({ collection, overrideAccess: false, user })
    await expect(ask).rejects.toMatchObject({ name: 'Forbidden' })
    expect(payload.collections[collection].config.admin.hidden).toBe(true)
  },
)
