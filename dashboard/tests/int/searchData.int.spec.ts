import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { getPayload } from 'payload'
import { afterAll, beforeEach, expect, it } from 'vitest'

import { loadSearchData } from '@/app/(dashboard)/admin/(shell)/[source]/[id]/search-data'
import { addDays, datesFrom } from '@/lib/dates'

import { gscProperty, stubGoogle, wipeGoogle } from '../googleStub'

const payload = await getPayload({ config })
const { drizzle, tables } = payload.db
const now = new Date('2026-12-23T12:00:00Z') // so the newest settled day is the 21st
const last = '2026-12-21'
let property: { id: number; siteUrl: string }
let asked: unknown[]

const wipe = async () => {
  await wipeGoogle(payload)
  await drizzle.execute(sql`truncate gsc_rows, coverage, report_cache, url_inspections`)
}
beforeEach(async () => {
  await wipe()
  asked = stubGoogle(() => ({}))
  property = await gscProperty(payload)
})
afterAll(async () => {
  await wipe()
  await payload.destroy()
})

type Row = { query?: string; page?: string; clicks: number; impressions: number; position?: number }
/** Saves one dataset for the `days` days up to the 23rd, today included. */
async function save(
  dataset: string,
  days: number,
  rows: (date: string) => Row[],
  but: string[] = [],
) {
  const all = datesFrom(addDays('2026-12-23', 1 - days), '2026-12-23').filter(
    (d) => !but.includes(d),
  )
  await drizzle.insert(tables.coverage).values(
    all.map((date) => ({ source: 'gsc', propertyRef: property.id, dataset: `web:${dataset}`, date, fetchedAt: now.toISOString() })), // prettier-ignore
  )
  const values = all.flatMap(
    (date) =>
    rows(date).map((row) => ({ property: property.id, searchType: 'web', dataset, date, position: 5, ctr: row.clicks / row.impressions, ...row })), // prettier-ignore
  )
  if (values.length) await drizzle.insert(tables.gsc_rows).values(values)
}
const recent = (date: string) => date > addDays(last, -7)

it('has nothing to show before the first sync', async () => {
  expect(await loadSearchData(payload, property, {})).toBeNull()
})

it('compares whole periods, takes totals from the total, and never asks Google', async () => {
  // The two newest days are half counted, and must stay out.
  await save('total', 20, (date) => [{ clicks: date > last ? 1000 : recent(date) ? 20 : 10, impressions: 100, position: recent(date) ? 4 : 8 }]) // prettier-ignore
  await save('query', 20, (date) => [
    { query: 'up', clicks: recent(date) ? 9 : 1, impressions: 10 },
    { query: 'down', clicks: recent(date) ? 1 : 5, impressions: 10 },
    ...(recent(date) ? [] : [{ query: 'gone', clicks: 2, impressions: 10 }]),
  ])
  const data = (await loadSearchData(payload, property, { days: '7' }, now))!
  expect(data.range).toEqual({ from: '2026-12-15', to: last })
  expect(data.before).toEqual({ from: '2026-12-08', to: '2026-12-14' })
  expect(data.totals).toMatchObject({ a: { clicks: 140, position: 4 }, b: { clicks: 70, position: 8 } }) // prettier-ignore
  expect(data.namedClicks).toBe(70)
  expect(data.points).toHaveLength(7)
  expect(data.points[0]).toMatchObject({
    from: '2026-12-15',
    now: { clicks: 20 },
    before: { from: '2026-12-08', clicks: 10 },
  })
  expect(data.queries).toMatchObject({
    compared: true,
    rows: [
      { query: 'up', change: { clicks: 56 } },
      { query: 'down', change: { clicks: -28 } },
      { query: 'gone', a: { impressions: 0 }, change: { clicks: -14 } },
    ],
  })
  expect(data.pages).toMatchObject({ missing: 7, compared: false, rows: [] })
  expect(data).toMatchObject({ ai: null, index: null, sitemaps: null })
  expect(asked).toEqual([])
})

it('leaves a gap for a missing day, and compares with nothing that has one', async () => {
  await save('total', 20, () => [{ clicks: 10, impressions: 100 }], ['2026-12-10', '2026-12-18'])
  const data = (await loadSearchData(payload, property, { days: '7' }, now))!
  expect(data).toMatchObject({ missing: 1, before: null })
  expect(data.points.map(({ now }) => now?.clicks ?? null)).toEqual([10, 10, 10, null, 10, 10, 10])
  expect(data.points.every(({ before }) => before === null)).toBe(true)
})

it('shows long periods in whole weeks, as far back as there is history', async () => {
  await save('total', 40, () => [{ clicks: 10, impressions: 100 }])
  const data = (await loadSearchData(payload, property, { days: '364' }, now))!
  expect(data.range).toEqual({ from: addDays(last, -34), to: last })
  expect(data.points.map(({ now }) => now?.clicks)).toEqual([70, 70, 70, 70, 70])
  // What isn't on offer falls back to the usual.
  expect(await loadSearchData(payload, property, { days: '3', type: 'x' }, now)).toMatchObject({ days: 28, type: 'web' }) // prettier-ignore
})

it('shows the last inspection of each page and what AI apps asked for', async () => {
  await save('total', 40, () => [{ clicks: 10, impressions: 100 }])
  const inspected = (url: string, verdict: string, coverageState: string, fetchedAt: string) => ({
    property: property.id,
    url,
    verdict,
    coverageState,
    result: {},
    fetchedAt, // prettier-ignore
  })
  await drizzle
    .insert(tables.url_inspections)
    .values([
      inspected(
        'https://cedar.example/',
        'NEUTRAL',
        'URL is unknown to Google',
        '2026-12-01T00:00Z',
      ),
      inspected('https://cedar.example/', 'PASS', 'Submitted and indexed', '2026-12-20T00:00Z'),
      inspected('https://cedar.example/a', 'NEUTRAL', 'Not found (404)', '2026-12-20T00:00Z'),
    ])
  const report = (dimensions: string[], rows: object[], extra = {}) => ({
    source: 'gsc',
    propertyRef: property.id,
    kind: 'report',
    fetchedAt: now.toISOString(), // prettier-ignore
    requestHash: JSON.stringify({ dimensions, extra }),
    request: { type: 'web', scope: 'generativeAi', dimensions, ...extra },
    dateStart: '2026-12-12',
    dateEnd: last,
    result: { rows }, // prettier-ignore
  })
  await drizzle
    .insert(tables.report_cache)
    .values([
      report([], [{ clicks: 1, impressions: 2 }], { dimensionFilterGroups: [{ filters: [] }] }),
      report([], [{ clicks: 25, impressions: 300 }]),
      report(['page'], [{ keys: ['https://cedar.example/'], clicks: 20, impressions: 200 }]),
    ])
  const data = (await loadSearchData(payload, property, {}, now))!
  expect(data.index).toMatchObject({
    checked: 2,
    indexed: 1,
    left: [{ reason: 'Not found (404)', pages: 1, urls: ['https://cedar.example/a'] }],
  })
  expect(data.ai).toMatchObject({ clicks: 25, ofClicks: 100, pages: [{ clicks: 20 }] })
})
