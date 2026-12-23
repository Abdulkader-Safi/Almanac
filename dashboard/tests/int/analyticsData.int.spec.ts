import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { getPayload } from 'payload'
import { afterAll, beforeEach, expect, it } from 'vitest'

import { loadAnalyticsData } from '@/app/(dashboard)/admin/(shell)/[source]/[id]/analytics-data'
import { addDays, datesFrom } from '@/lib/dates'

import { ga4Property, stubGoogle, wipeGoogle } from '../googleStub'

const payload = await getPayload({ config })
const { drizzle, tables } = payload.db
const now = new Date('2026-12-23T12:00:00Z') // so the newest settled day is the 21st
const last = '2026-12-21'
let property: { id: number; timeZone: string }
let asked: unknown[]

const wipe = async () => {
  await wipeGoogle(payload)
  await drizzle.execute(sql`truncate ga4_rows, coverage, report_cache`)
}
beforeEach(async () => {
  await wipe()
  asked = stubGoogle(() => ({}))
  property = { id: (await ga4Property(payload)).id, timeZone: 'Asia/Kuwait' }
})
afterAll(async () => {
  await wipe()
  await payload.destroy()
})

type Row = { value?: string; sessions: number; screenPageViews: number; newUsers?: number }
/** Saves one dataset for the `days` days up to the 23rd, today included. */
async function save(
  dataset: string,
  days: number,
  rows: (date: string) => Row[],
  but: string[] = [],
) {
  const all = datesFrom(addDays('2026-12-23', 1 - days), '2026-12-23').filter(
    (date) => !but.includes(date),
  )
  const fetchedAt = now.toISOString()
  await drizzle
    .insert(tables.coverage)
    .values(
      all.map((date) => ({ source: 'ga4', propertyRef: property.id, dataset, date, fetchedAt })),
    )
  const values = all.flatMap((date) =>
    rows(date).map((row) => ({
      property: property.id,
      dataset,
      date,
      activeUsers: row.sessions / 2,
      ...row,
    })),
  )
  await drizzle.insert(tables.ga4_rows).values(values)
}
const recent = (date: string) => date > addDays(last, -7)

it('averages users and sessions, adds up the rest, and never asks Google', async () => {
  expect(await loadAnalyticsData(payload, property, {})).toBeNull()
  await save('total', 20, (date) => [
    { sessions: date > last ? 9000 : recent(date) ? 40 : 20, screenPageViews: 100, newUsers: 3 },
  ])
  await save('channel', 20, (date) => [
    { value: 'Direct', sessions: 10, screenPageViews: recent(date) ? 10 : 30 },
    ...(recent(date) ? [{ value: 'Email', sessions: 4, screenPageViews: 20 }] : []),
  ])
  const data = (await loadAnalyticsData(payload, property, { days: '7' }, now))!
  expect(data).toMatchObject({
    range: { from: '2026-12-15', to: last },
    compared: true,
    figures: { sessions: 40, activeUsers: 20, screenPageViews: 700, newUsers: 21 },
    earlier: { sessions: 20, activeUsers: 10, screenPageViews: 700 },
  })
  expect(data.points[0]).toMatchObject({ now: { sessions: 40 }, before: { sessions: 20 } })
  expect(data.channels).toMatchObject({
    compared: true,
    top: [
      { name: 'Email', now: { sessions: 4, screenPageViews: 140 } },
      { name: 'Direct', now: { sessions: 10, screenPageViews: 70 } },
    ],
    rises: [{ name: 'Email', change: 140 }],
    falls: [{ name: 'Direct', change: -140 }],
  })
  expect(data.pages).toMatchObject({ missing: 7, compared: false, top: [] })
  expect(data).toMatchObject({ counted: [], annotations: null, streams: null })
  expect(asked).toEqual([])
})

it('averages over the days it has, and shows a week as an average day', async () => {
  await save('total', 40, () => [{ sessions: 10, screenPageViews: 50 }], ['2026-12-18'])
  const week = (await loadAnalyticsData(payload, property, { days: '7' }, now))!
  expect(week).toMatchObject({ missing: 1, compared: false, earlier: null })
  expect(week.figures).toMatchObject({ sessions: 10, screenPageViews: 300 })
  const long = (await loadAnalyticsData(payload, property, { days: '364' }, now))!
  expect(long.points.map(({ now }) => now?.sessions)).toEqual([10, 10, 10, 10, undefined])
  expect(long.points[0].now).toMatchObject({ screenPageViews: 350 })
})

it("shows Google's own totals for whole periods, and what AI apps asked for", async () => {
  await save('total', 20, () => [{ sessions: 10, screenPageViews: 50 }])
  const cached = (kind: string, request: object, result: object, extra = {}) => ({
    source: 'ga4',
    propertyRef: property.id,
    kind,
    requestHash: JSON.stringify([kind, request, extra]),
    request,
    result,
    fetchedAt: now.toISOString(),
    final: kind === 'report',
    ...extra,
  })
  const report = (users: string, request = {}, extra = {}) =>
    cached(
      'report',
      { dimensions: [], dateRanges: [{}], metrics: [{ name: 'activeUsers' }], ...request },
      { metricHeaders: [{ name: 'activeUsers' }], rows: [{ metricValues: [{ value: users }] }] },
      { dateStart: '2026-11-01', dateEnd: '2026-11-30', ...extra },
    )
  await drizzle.insert(tables.report_cache).values([
    report('120'),
    report('1', { dimensionFilter: {} }),
    report('2', { dimensions: [{ name: 'country' }] }),
    report('3', {}, { dateStart: '2026-12-01', dateEnd: '2026-12-23', final: false }),
    cached('annotations', {}, { all: [{ title: 'Launch', annotationDate: { year: 2026, month: 12, day: 2 } }] }), // prettier-ignore
    cached('property_details', {}, { streams: [{ displayName: 'Site', type: 'WEB_DATA_STREAM', webStreamData: { defaultUri: 'https://cedar.example' } }] }), // prettier-ignore
  ])
  const data = (await loadAnalyticsData(payload, property, {}, now))!
  expect(data.counted).toEqual([
    { from: '2026-11-01', to: '2026-11-30', numbers: { activeUsers: 120 } },
  ])
  expect(data.annotations?.list).toMatchObject([{ title: 'Launch', start_date: '2026-12-02' }])
  expect(data.streams?.list).toEqual([{ name: 'Site', app: false, at: 'https://cedar.example' }])
})
