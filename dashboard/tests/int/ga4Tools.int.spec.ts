import config from '@payload-config'
import type { Client } from '@modelcontextprotocol/client'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { datesFrom } from '@/lib/dates'
import { ensureGa4 } from '@/lib/planner/ga4'

import { ga4Property, googleSays, stubGoogle, wipeGoogle } from '../googleStub'
import { ask, closeAll, connect, signIn } from '../mcpClient'

vi.mock('node:timers/promises', () => ({ setTimeout: async () => {} }))

/** One page view. */
type View = { user: string; visit: string; channel: string; page: string; seconds: number }
type Request = {
  url: string
  dateRanges: { startDate: string; endDate: string }[]
  dimensions: { name: string }[]
  metrics: { name: string }[]
  limit: string
  offset?: string
  dimensionFilter?: object
  metricFilter?: object
  orderBys?: object[]
}

let payload: Payload
let app: Client
let property: number
let asked: Request[]
let views: (date: string) => View[]
let down: Error | null
let metadata: object
const view = (user: string, visit: string, channel: string, page = '/', seconds = 10): View => ({
  user,
  visit,
  channel,
  page,
  seconds,
})

/** Counts people and visits once each per row, as Google does. */
function runReport({ dateRanges, dimensions, metrics, limit, offset = '0' }: Request) {
  const rows = dateRanges.flatMap(({ startDate, endDate }, n) => {
    const groups = new Map<string, View[]>()
    for (const date of datesFrom(startDate, endDate)) {
      for (const one of views(date)) {
        const names: Record<string, string> = {
          date: date.replaceAll('-', ''),
          sessionDefaultChannelGroup: one.channel,
          landingPage: one.page,
          pagePath: one.page,
        }
        const key = JSON.stringify([
          ...dimensions.map(({ name }) => names[name]),
          ...(dateRanges.length > 1 ? [`date_range_${n}`] : []),
        ])
        groups.set(key, [...(groups.get(key) ?? []), one])
      }
    }
    return [...groups].map(([key, list]) => {
      const people = new Set(list.map((v) => v.user)).size
      const visits = new Set(list.map((v) => v.visit)).size
      const numbers: Record<string, number> = {
        activeUsers: people,
        sessions: visits,
        engagedSessions: visits,
        screenPageViews: list.length,
        userEngagementDuration: list.reduce((sum, v) => sum + v.seconds, 0),
        screenPageViewsPerSession: list.length / visits,
      }
      return {
        dimensionValues: (JSON.parse(key) as string[]).map((value) => ({ value })),
        metricValues: metrics.map(({ name }) => ({ value: String(numbers[name] ?? 0) })),
      }
    })
  })
  return {
    dimensionHeaders: [...dimensions, ...(dateRanges.length > 1 ? [{ name: 'dateRange' }] : [])],
    rows: rows.slice(Number(offset), Number(offset) + Number(limit)),
    rowCount: rows.length,
    metadata,
    propertyQuota: { tokensPerDay: { consumed: 3, remaining: 199_000 } },
  }
}
async function answer(name: string, args = {}) {
  const { isError, text } = await ask(app, name, { property_id: '123', ...args })
  if (isError) throw new Error(text)
  return JSON.parse(text)
}
const week = { date_ranges: [{ start_date: '2026-12-01', end_date: '2026-12-07' }] }
const lastEntry = async () =>
  (await payload.find({ collection: 'audit-log', sort: '-id', limit: 1, depth: 0 })).docs[0]
const usage = async () =>
  (await payload.find({ collection: 'quota-usage', overrideAccess: true })).docs.map(
    ({ source, units, syncUnits }) => ({ source, units, syncUnits }),
  )

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  await wipeGoogle(payload)
  property = (await ga4Property(payload)).id
  await signIn(payload, 'token')
  down = null
  metadata = {}
  // Ana comes every day. Omar's one visit runs past midnight, from the 2nd into the 3rd.
  views = (date) => [
    view('ana', `ana-${date}`, 'Direct'),
    ...(date === '2026-12-02' || date === '2026-12-03'
      ? [view('omar', 'omar-1', 'Organic Search', '/shop', 30)]
      : []),
  ]
  asked = stubGoogle((request) => {
    if (down) throw down
    return runReport(request as never)
  }) as never
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T20:00:00Z') })
  app = await connect('token')
})
afterEach(async () => {
  await closeAll()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
afterAll(async () => {
  await wipeGoogle(payload)
  await payload.destroy()
})

describe('ga4_run_report', () => {
  it('takes users and visits of a range from one report for that range', async () => {
    const metrics = ['activeUsers', 'sessions', 'screenPageViews']
    const { rows, meta } = await answer('ga4_run_report', { ...week, metrics })
    expect(rows).toEqual([{ activeUsers: 2, sessions: 8, screenPageViews: 9 }]) // summed: 9 and 9
    expect(meta).toMatchObject({ source: 'google', dataThrough: '2026-12-07' })
    expect(asked.map((one) => one.dimensions)).toEqual([[]])
    const again = await answer('ga4_run_report', { ...week, metrics })
    expect(again).toMatchObject({ rows, meta: { source: 'history' } })
    expect(asked).toHaveLength(1)
  })

  it('answers days, and what adds up, from saved daily rows', async () => {
    const byChannel = { ...week, dimensions: ['sessionDefaultChannelGroup'] }
    const first = await answer('ga4_run_report', { ...byChannel, metrics: ['screenPageViews'] })
    expect(first.rows).toEqual([
      { sessionDefaultChannelGroup: 'Direct', screenPageViews: 7 },
      { sessionDefaultChannelGroup: 'Organic Search', screenPageViews: 2 },
    ])
    expect(first).toMatchObject({ time_zone: 'Asia/Kuwait', currency: 'KWD' })
    const perDay = await answer('ga4_run_report', {
      ...week,
      dimensions: ['date', 'sessionDefaultChannelGroup'],
      metrics: ['sessions', 'activeUsers'],
      order_bys: [{ field: 'date', desc: false }],
    })
    expect(perDay.meta.source).toBe('history')
    expect(perDay.rows).toHaveLength(9)
    expect(perDay.rows[2]).toEqual({
      date: '2026-12-02',
      sessionDefaultChannelGroup: 'Organic Search',
      sessions: 1,
      activeUsers: 1,
    })
    expect(asked).toHaveLength(1)
    const visits = await answer('ga4_run_report', { ...byChannel, metrics: ['sessions'] })
    expect(visits.rows).toContainEqual({
      sessionDefaultChannelGroup: 'Organic Search',
      sessions: 1,
    })
    expect(asked).toHaveLength(2)
  })

  it('leaves out rows with only zeros, as Google does', async () => {
    const { rows } = await answer('ga4_run_report', { ...week, metrics: ['keyEvents'] })
    expect(rows).toEqual([])
  })

  it("reads dates in the property's time zone", async () => {
    vi.setSystemTime(new Date('2026-12-22T21:30:00Z')) // already the 23rd in Kuwait
    const { date_ranges, meta } = await answer('ga4_run_report', { metrics: ['sessions'] })
    expect(date_ranges).toEqual([{ start_date: '2026-11-25', end_date: '2026-12-22' }])
    expect(meta.notes).toEqual([expect.stringContaining('still counting')])
  })

  it('says which range a row belongs to', async () => {
    const date_ranges = [
      { start_date: '2026-12-01', end_date: '2026-12-02' },
      { start_date: '2026-12-03', end_date: '2026-12-04' },
    ]
    const { rows } = await answer('ga4_run_report', { date_ranges, metrics: ['screenPageViews'] })
    expect(rows).toEqual([
      { date_range: '2026-12-01 to 2026-12-02', screenPageViews: 3 },
      { date_range: '2026-12-03 to 2026-12-04', screenPageViews: 3 },
    ])
  })

  it('sends filters and order to Google as it wants them', async () => {
    await answer('ga4_run_report', {
      ...week,
      dimensions: ['pagePath'],
      metrics: ['screenPageViews'],
      dimension_filter: {
        match: 'any',
        filters: [
          { field: 'pagePath', operator: 'begins_with', values: ['/shop'] },
          { field: 'country', operator: 'in_list', values: ['Kuwait', 'Oman'], not: true },
        ],
      },
      metric_filter: {
        filters: [{ field: 'screenPageViews', operator: 'greater_than', value: 1 }],
      },
      order_bys: [{ field: 'pagePath', desc: false }],
    })
    const caseSensitive = false
    const values = ['Kuwait', 'Oman']
    expect(asked[0]).toMatchObject({
      dimensionFilter: {
        orGroup: {
          expressions: [
            {
              filter: {
                fieldName: 'pagePath',
                stringFilter: { matchType: 'BEGINS_WITH', value: '/shop', caseSensitive },
              },
            },
            {
              notExpression: {
                filter: { fieldName: 'country', inListFilter: { values, caseSensitive } },
              },
            },
          ],
        },
      },
      metricFilter: {
        andGroup: {
          expressions: [
            {
              filter: {
                fieldName: 'screenPageViews',
                numericFilter: { operation: 'GREATER_THAN', value: { doubleValue: 1 } },
              },
            },
          ],
        },
      },
      orderBys: [{ desc: false, dimension: { dimensionName: 'pagePath' } }],
    })
  })

  it('gives every row once over pages, from rows and from a report', async () => {
    views = () => Array.from({ length: 25 }, (_, i) => view('ana', 'v', 'Direct', `/${i}`))
    for (const dimension of ['landingPage', 'pagePath']) {
      const args = { ...week, dimensions: [dimension], metrics: ['screenPageViews'], row_limit: 10 }
      const seen: string[] = []
      let cursor: string | undefined
      do {
        const { rows, meta } = await answer('ga4_run_report', { ...args, cursor })
        seen.push(...rows.map((row: Record<string, string>) => row[dimension]))
        cursor = meta.nextCursor ?? undefined
      } while (cursor)
      expect(seen).toHaveLength(25)
      expect(new Set(seen).size).toBe(25)
    }
    expect(asked).toHaveLength(2)
  })

  it('says when Google held rows back', async () => {
    metadata = { subjectToThresholding: true }
    const report = await answer('ga4_run_report', { ...week, metrics: ['sessions'] })
    expect(report.meta).toMatchObject({
      truncated: true,
      notes: [expect.stringContaining('protect their privacy')],
    })
    const rows = await answer('ga4_run_report', { ...week, metrics: ['screenPageViews'] })
    expect(rows.meta.truncated).toBe(true)
  })

  it.each([
    [{ metrics: [] }, 'metrics'],
    [{ metrics: ['drop table'] }, 'ga4_metadata'],
    [{ metrics: ['sessions'], order_bys: [{ field: 'country' }] }, "country, which isn't in this"],
    [{ metrics: ['sessions'], property_id: 'cedar' }, 'property_id is a number'],
    [
      {
        metrics: ['sessions'],
        dimension_filter: { filters: [{ field: 'country', values: ['a', 'b'] }] },
      },
      'equals takes one value',
    ],
  ])('explains what is wrong with %j', async (args, words) => {
    await expect(answer('ga4_run_report', args)).rejects.toThrow(words)
    expect(asked).toHaveLength(0)
  })

  it.each([
    [429, 'Exhausted property tokens per day.', 'Analytics quota for this property is used up', 3],
    [429, 'This property is denied access to the API.', 'treats its demo properties', 1],
    [400, 'Field nope is not a valid metric.', 'Field nope is not a valid metric.', 1],
    [500, 'internal', "The Google Analytics API didn't answer", 1], // ten of these block the project
  ])('says it in plain words after a %i: %s', async (status, message, words, calls) => {
    down = googleSays(status, message)
    const ask = answer('ga4_run_report', { ...week, metrics: ['sessions'] })
    await expect(ask).rejects.toThrow(words)
    expect(await lastEntry()).toMatchObject({ outcome: 'error', googleCalls: calls })
  })

  it('counts the tokens Google says an answer cost', async () => {
    await answer('ga4_run_report', { ...week, metrics: ['sessions'] })
    await answer('ga4_run_report', { ...week, metrics: ['screenPageViews'] })
    expect(await usage()).toEqual([{ source: 'ga4', units: 6, syncUnits: 0 }])
    const need = { property, propertyId: 'properties/123', timeZone: 'Asia/Kuwait', sync: true }
    const range = { from: '2026-12-01', to: '2026-12-07' }
    await ensureGa4(payload, { ...need, ...range, dataset: 'channel' })
    expect(await usage()).toEqual([{ source: 'ga4', units: 9, syncUnits: 3 }])
  })
})

describe('ga4_realtime', () => {
  it('asks Google every time and saves nothing', async () => {
    asked = stubGoogle(() => ({
      rows: [{ dimensionValues: [{ value: 'Kuwait' }], metricValues: [{ value: '2' }] }],
      rowCount: 1,
    })) as never
    for (let i = 0; i < 2; i++) {
      const { rows, meta } = await answer('ga4_realtime', { dimensions: ['country'] })
      expect(rows).toEqual([{ country: 'Kuwait', activeUsers: 2 }])
      expect(meta).toMatchObject({ source: 'google', fetchedAt: '2026-12-22T20:00:00.000Z' })
    }
    expect(asked.map((one) => one.url.split('/').at(-1))).toEqual(
      Array(2).fill('properties/123:runRealtimeReport'.split('/')[1]),
    )
    for (const collection of ['report-cache', 'ga4-rows', 'coverage'] as const) {
      expect(await payload.count({ collection })).toEqual({ totalDocs: 0 })
    }
  })
})

describe('details, metadata and annotations', () => {
  const day = (d: number, month = 12) => ({ year: 2026, month, day: d })
  beforeEach(() => {
    asked = stubGoogle(({ url }) => {
      if (url.includes('dataStreams')) {
        const webStreamData = { defaultUri: 'https://cedar.example', measurementId: 'G-1' }
        return { dataStreams: [{ displayName: 'Site', type: 'WEB_DATA_STREAM', webStreamData }] }
      }
      if (url.includes('metadata')) {
        return {
          dimensions: [
            { apiName: 'country', uiName: 'Country', category: 'Geography', description: 'Where' },
            { apiName: 'customEvent:plan', uiName: 'Plan', customDefinition: true },
          ],
          metrics: [{ apiName: 'totalRevenue', uiName: 'Total revenue', description: 'Money' }],
        }
      }
      if (url.includes('reportingDataAnnotations')) {
        if (!url.includes('pageToken') && asked.length % 2 === 1) {
          const range = { startDate: day(20, 11), endDate: day(3) }
          return {
            reportingDataAnnotations: [{ title: 'Sale', annotationDateRange: range }],
            nextPageToken: 'two',
          }
        }
        return {
          reportingDataAnnotations: [
            { title: 'Launch', annotationDate: day(5), systemGenerated: true },
            { title: 'Old', annotationDate: day(5, 1) },
          ],
        }
      }
      return { displayName: 'Cedar', timeZone: 'Asia/Kuwait', currencyCode: 'KWD' }
    }) as never
  })

  it('shows name, zone, currency and streams, once a day', async () => {
    for (const source of ['google', 'history']) {
      expect(await answer('ga4_property_details')).toMatchObject({
        meta: { source },
        property_id: '123',
        name: 'Cedar',
        time_zone: 'Asia/Kuwait',
        currency: 'KWD',
        streams: [{ name: 'Site', url: 'https://cedar.example', measurement_id: 'G-1' }],
        history: null,
      })
    }
    expect(asked).toHaveLength(2)
  })

  it('lists names, searches them, and marks custom ones', async () => {
    const { dimensions, metrics } = await answer('ga4_metadata')
    expect(dimensions).toEqual([
      { name: 'country', label: 'Country', category: 'Geography' },
      { name: 'customEvent:plan', label: 'Plan', custom: true },
    ])
    expect(metrics).toHaveLength(1)
    const found = await answer('ga4_metadata', { search: 'REVENUE' })
    expect(found).toMatchObject({ dimensions: [], metrics: [{ description: 'Money' }] })
    expect((await answer('ga4_metadata', { custom_only: true })).dimensions).toHaveLength(1)
    expect(asked).toHaveLength(1)
  })

  it('lists the annotations of a period, over all pages', async () => {
    const args = { start_date: '2026-12-01', end_date: '2026-12-22' }
    const { annotations } = await answer('ga4_annotations', args)
    expect(annotations).toEqual([
      {
        start_date: '2026-12-05',
        end_date: '2026-12-05',
        title: 'Launch',
        description: null,
        by_google: true,
      },
      {
        start_date: '2026-11-20',
        end_date: '2026-12-03',
        title: 'Sale',
        description: null,
        by_google: false,
      },
    ])
    expect((await answer('ga4_annotations')).annotations).toHaveLength(3)
    expect(asked).toHaveLength(2)
  })
})
