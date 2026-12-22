import config from '@payload-config'
import { OAuth2Client } from 'google-auth-library'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { addDays, datesFrom } from '@/lib/dates'
import { ensureGsc, type Need } from '@/lib/planner/gsc'
import { readGsc } from '@/lib/planner/readGsc'
import { report } from '@/lib/planner/reportCache'

import {
  addConnection,
  googleSays,
  gscProperty,
  stubGoogle,
  wipeGoogle,
  type Ask,
  type GoogleRow,
} from '../googleStub'

vi.mock('node:timers/promises', () => ({
  setTimeout: async (_: number, __: unknown, { signal }: { signal?: AbortSignal }) =>
    signal?.throwIfAborted(),
}))

let payload: Payload
let need: Need
let connection: number
let asked: Ask[]
/** What Google holds for each date, without the date itself. */
let google: (date: string, ask: Ask) => GoogleRow[] | undefined
const row = (clicks: number, impressions: number, position: number, ...names: string[]) => ({
  keys: names,
  clicks,
  impressions,
  ctr: impressions ? clicks / impressions : 0,
  position,
})
const spans = () => asked.map((ask) => `${ask.startDate} ${ask.endDate}`)
const at = (time: string) => vi.setSystemTime(new Date(time))
const total = async () => (await readGsc(payload, need))[0]

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  await wipeGoogle(payload)
  const property = await gscProperty(payload)
  connection = property.connection
  const range = { from: '2026-11-25', to: '2026-12-22' }
  const what = { searchType: 'web', dataset: 'total' } as const
  need = { property: property.id, siteUrl: property.siteUrl, ...what, ...range }
  google = () => [row(10, 100, 5)]
  asked = stubGoogle((ask) => {
    const all = datesFrom(ask.startDate, ask.endDate).flatMap((date) =>
      (google(date, ask) ?? []).map((r) => ({ ...r, keys: [date, ...(r.keys ?? [])] })),
    )
    return { rows: all.slice(ask.startRow, ask.startRow + ask.rowLimit) }
  })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T20:00:00Z') })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})
afterAll(async () => {
  await wipeGoogle(payload)
  await payload.destroy()
})

describe('what is fetched', () => {
  it('asks once for 28 days, then answers from history for an hour', async () => {
    expect(await ensureGsc(payload, need)).toEqual({
      source: 'google',
      googleCalls: 1,
      fetchedAt: new Date('2026-12-22T20:00:00Z'),
      dataThrough: '2026-12-22',
      truncated: false,
      notes: [],
    })
    expect(asked[0]).toMatchObject({ dimensions: ['date'], type: 'web', dataState: 'all' })
    at('2026-12-22T20:59:00Z')
    expect(await ensureGsc(payload, need)).toMatchObject({ source: 'history', googleCalls: 0 })
    expect(spans()).toEqual(['2026-11-25 2026-12-22'])
    expect(await total()).toMatchObject({ clicks: 280, impressions: 2_800 })
  })

  it('asks again only for recent dates once the copy is an hour old', async () => {
    await ensureGsc(payload, need)
    at('2026-12-22T21:00:00Z')
    google = () => [row(11, 100, 5)]
    expect(await ensureGsc(payload, need)).toMatchObject({ source: 'mixed', googleCalls: 1 })
    expect(spans()[1]).toBe('2026-12-15 2026-12-22')
    expect(await total()).toMatchObject({ clicks: 20 * 10 + 8 * 11 })
  })

  it('never asks twice for a final date', async () => {
    need = { ...need, from: '2026-11-01', to: '2026-11-30' }
    await ensureGsc(payload, need)
    at('2027-12-01T20:00:00Z')
    expect(await ensureGsc(payload, need)).toMatchObject({ source: 'history', googleCalls: 0 })
    expect(asked).toHaveLength(1)
  })

  it('fills only the gaps, and remembers dates without rows', async () => {
    google = () => undefined
    await ensureGsc(payload, { ...need, from: '2026-11-10', to: '2026-11-12' })
    await ensureGsc(payload, { ...need, from: '2026-11-20', to: '2026-11-20' })
    asked.length = 0
    need = { ...need, from: '2026-11-08', to: '2026-11-22' }
    const { source, dataThrough } = await ensureGsc(payload, need)
    expect({ source, dataThrough }).toEqual({ source: 'mixed', dataThrough: null })
    expect(spans().sort()).toEqual([
      '2026-11-08 2026-11-09',
      '2026-11-13 2026-11-19',
      '2026-11-21 2026-11-22',
    ])
    await ensureGsc(payload, need)
    expect(asked).toHaveLength(3)
  })

  it('keeps datasets and search types apart', async () => {
    await ensureGsc(payload, need)
    await ensureGsc(payload, { ...need, searchType: 'image' })
    await ensureGsc(payload, { ...need, dataset: 'page' })
    expect(asked.map((ask) => [ask.type, ask.dimensions.join()])).toEqual([
      ['web', 'date'],
      ['image', 'date'],
      ['web', 'date,page'],
    ])
  })

  it('pages through big answers and marks a day that Google cut short', async () => {
    const many = Array.from({ length: 50_000 }, (_, i) => row(0, 1, 9, `q${i}`))
    google = (date) => (date === '2026-12-01' ? many : [row(1, 1, 1, 'q')])
    need = { ...need, dataset: 'query', from: '2026-11-30', to: '2026-12-02' }
    const { truncated, notes } = await ensureGsc(payload, need)
    expect(asked.map((ask) => ask.startRow)).toEqual([0, 25_000, 50_000])
    expect({ truncated, notes }).toEqual({
      truncated: true,
      notes: ['Google left out the smallest rows of the busiest days: 2026-12-01.'],
    })
    expect(await total()).toMatchObject({ clicks: 2, impressions: 50_002 })
  })

  it('refuses what Google has no numbers for, without asking', async () => {
    const ask = ensureGsc(payload, { ...need, searchType: 'discover', dataset: 'query' })
    await expect(ask).rejects.toThrow("Google doesn't break Discover down by query.")
    expect(asked).toHaveLength(0)
  })
})

describe('what is kept', () => {
  it('replaces a recent day, so a query that Google dropped goes', async () => {
    need = { ...need, dataset: 'query', from: '2026-12-20', to: '2026-12-20' }
    google = () => [row(3, 30, 2, 'cedar'), row(1, 10, 8, 'pine')]
    await ensureGsc(payload, need)
    at('2026-12-22T22:00:00Z')
    google = () => [row(4, 40, 2, 'cedar')]
    await ensureGsc(payload, need)
    expect(await readGsc(payload, need, { by: ['query'] })).toEqual([
      { query: 'cedar', clicks: 4, impressions: 40, ctr: 0.1, position: 2 },
    ])
  })

  it('keeps saved rows when Google answers with nothing', async () => {
    await ensureGsc(payload, need)
    at('2026-12-22T22:00:00Z')
    google = () => undefined
    expect(await ensureGsc(payload, need)).toMatchObject({ dataThrough: '2026-12-22' })
    expect(await total()).toMatchObject({ clicks: 280 })
  })

  it('answers for dates Google has dropped, and never asks for those', async () => {
    need = { ...need, from: '2026-11-01', to: '2026-11-30' }
    await ensureGsc(payload, need)
    at('2028-06-15T20:00:00Z')
    expect(await ensureGsc(payload, need)).toMatchObject({ source: 'history', notes: [] })
    expect(await total()).toMatchObject({ clicks: 300 })
    const { notes } = await ensureGsc(payload, { ...need, from: '2026-10-30' })
    expect(notes).toEqual([
      'Google keeps 16 months, and Almanac has nothing saved for 2026-10-30 to 2026-10-31. Those dates are left out.',
    ])
    expect(asked).toHaveLength(1)
  })

  it('puts the first and last date with numbers on the property', async () => {
    google = (date) => (date <= '2026-12-20' ? [row(1, 1, 1)] : undefined)
    await ensureGsc(payload, need)
    await ensureGsc(payload, { ...need, from: '2026-12-01', to: '2026-12-02', dataset: 'total' })
    const saved = await payload.findByID({ collection: 'gsc-properties', id: need.property })
    expect(saved).toMatchObject({ historyFrom: '2026-11-25', historyTo: '2026-12-20' })
  })
})

describe('when Google fails', () => {
  it('answers with what is saved and says which dates are missing', async () => {
    await ensureGsc(payload, { ...need, to: '2026-12-05' })
    await ensureGsc(payload, { ...need, from: '2026-12-20', to: '2026-12-22' })
    at('2026-12-22T22:00:00Z')
    google = () => {
      throw googleSays(503)
    }
    const { source, notes } = await ensureGsc(payload, need)
    const down = "The Search Console API didn't answer. Try again in a few minutes."
    expect(source).toBe('history')
    expect(notes).toEqual([
      `${down} These dates are left out: 2026-12-06 to 2026-12-19.`,
      `${down} These dates may be out of date: 2026-12-20 to 2026-12-22.`,
    ])
    expect(await total()).toMatchObject({ clicks: 14 * 10 })
  })

  it('says so when nothing is saved, and saves nothing', async () => {
    google = () => {
      throw googleSays(429)
    }
    const message =
      "Google's Search Console quota for this property is used up, try again in 15 minutes."
    await expect(ensureGsc(payload, need)).rejects.toThrow(message)
    google = () => [row(1, 1, 1)]
    expect(await ensureGsc(payload, need)).toMatchObject({ source: 'google' })
  })

  it('stops when time is up, with the pieces that made it', async () => {
    const stop = new AbortController()
    google = (_, ask) => {
      if (asked.length > 2) stop.abort()
      return ask.startDate >= '2026-10-01' ? [row(1, 1, 1)] : undefined
    }
    need = { ...need, from: '2025-12-23', signal: stop.signal }
    const { notes, source } = await ensureGsc(payload, need)
    expect(source).toBe('google')
    expect(notes[0]).toMatch(
      /^Google took too long to answer\. These dates are left out: 2025-12-23/,
    )
    expect(asked.length).toBeLessThan(6)
  })

  it('moves to the next account when Google ended the login', async () => {
    const second = await addConnection(payload, 'two@example.com')
    const access = [{ connection }, { connection: second }]
    await payload.update({ collection: 'gsc-properties', id: need.property, data: { access } })
    const ended = new Error('invalid_grant')
    const isFirst = (client: OAuth2Client) => client.credentials.refresh_token === 'one@example.com'
    vi.spyOn(OAuth2Client.prototype, 'getAccessToken').mockImplementation(async function (
      this: OAuth2Client,
    ) {
      if (isFirst(this)) throw ended
      return { token: 'access' }
    })
    vi.spyOn(OAuth2Client.prototype, 'request').mockImplementation(async function (
      this: OAuth2Client,
    ) {
      if (isFirst(this)) throw ended
      return { data: { rows: [{ keys: ['2026-12-01'], clicks: 7, impressions: 7, ctr: 1 }] } }
    } as never)
    expect(await ensureGsc(payload, need)).toMatchObject({ source: 'google', notes: [] })
    expect(await total()).toMatchObject({ clicks: 7, position: 0 })
    const property = await payload.findByID({ collection: 'gsc-properties', id: need.property })
    expect(property.activeConnection).toMatchObject({ id: second })
  })

  it('throws for sync, and says when no account is left', async () => {
    await payload.update({
      collection: 'gsc-properties',
      id: need.property,
      data: { activeConnection: null },
    })
    await expect(ensureGsc(payload, { ...need, sync: true })).rejects.toThrow(/No connected Google/)
    expect(asked).toHaveLength(0)
  })
})

describe('sums', () => {
  it('weighs position by impressions and works out CTR from the sums', async () => {
    need = { ...need, dataset: 'page', from: '2026-12-01', to: '2026-12-02' }
    google = (date) =>
      date === '2026-12-01'
        ? [row(1, 10, 1, '/a'), row(0, 0, 0, '/b')]
        : [row(9, 990, 11, '/a'), row(20, 40, 3, '/B')]
    await ensureGsc(payload, need)
    expect(await readGsc(payload, need, { by: ['page'] })).toEqual([
      { page: '/B', clicks: 20, impressions: 40, ctr: 0.5, position: 3 },
      { page: '/a', clicks: 10, impressions: 1_000, ctr: 0.01, position: 10.9 },
      { page: '/b', clicks: 0, impressions: 0, ctr: 0, position: 0 },
    ])
    expect(await readGsc(payload, need, { by: ['date'] })).toMatchObject([
      { date: '2026-12-01', clicks: 1 },
      { date: '2026-12-02', clicks: 29 },
    ])
    const only = (operator: 'equals' | 'notEquals' | 'contains' | 'notContains', text: string) =>
      readGsc(payload, need, {
        by: ['page'],
        filters: [{ dimension: 'page', operator, expression: text }],
      }).then((rows) => rows.map((r) => r.page))
    expect(await only('equals', '/b')).toEqual(['/b'])
    expect(await only('notEquals', '/b')).toEqual(['/B', '/a'])
    expect(await only('contains', 'B')).toEqual(['/B', '/b'])
    expect(await only('notContains', "b' or 1=1 --")).toHaveLength(3)
    expect(await readGsc(payload, need, { by: ['page'], limit: 1, offset: 1 })).toMatchObject([
      { page: '/a' },
    ])
  })
})

describe('the report cache', () => {
  const dates = { from: '2026-11-01', to: '2026-11-30', timeZone: 'America/Los_Angeles' }
  const what = { source: 'gsc', propertyRef: 1, kind: 'report' } as const

  it('asks once for final dates, whatever order the request is written in', async () => {
    const ask = vi.fn(async () => ({ rows: [1] }))
    const first = await report(
      payload,
      { ...what, request: { a: 1, b: { c: 2, d: 3 } }, dates },
      ask,
    )
    expect(first).toMatchObject({ fromGoogle: true, result: { rows: [1] } })
    at('2028-01-01T00:00:00Z')
    const again = { ...what, request: { b: { d: 3, c: 2 }, a: 1 }, dates }
    expect(await report(payload, again, ask)).toEqual({
      result: { rows: [1] },
      fetchedAt: new Date('2026-12-22T20:00:00Z'),
      fromGoogle: false,
    })
    expect(ask).toHaveBeenCalledOnce()
    await report(payload, { ...again, propertyRef: 2 }, ask)
    await report(payload, { ...again, dates: { ...dates, from: '2026-11-02' } }, ask)
    await report(payload, { ...again, request: { a: 2 } }, ask)
    expect(ask).toHaveBeenCalledTimes(4)
  })

  it('asks again after an hour for recent dates, and after a day for a list', async () => {
    const ask = vi.fn(async () => ({}))
    const recent = { ...what, request: {}, dates: { ...dates, to: addDays('2026-12-22', -7) } }
    const list = { ...what, kind: 'sitemaps', request: {} } as const
    for (const [time, calls] of [
      ['2026-12-22T20:00:00Z', 2],
      ['2026-12-22T20:59:00Z', 2],
      ['2026-12-22T21:00:00Z', 3],
      ['2026-12-23T19:59:00Z', 4],
      ['2026-12-23T20:00:00Z', 5],
    ] as const) {
      at(time)
      await report(payload, recent, ask)
      await report(payload, list, ask)
      expect(ask).toHaveBeenCalledTimes(calls)
    }
  })

  it('gives the older copy when Google is down', async () => {
    const list = { ...what, kind: 'sitemaps', request: {} } as const
    const down = googleSays(503)
    const fail = () => Promise.reject(down)
    await expect(report(payload, list, fail)).rejects.toBe(down)
    await report(payload, list, async () => ({ old: true }))
    at('2026-12-25T20:00:00Z')
    expect(await report(payload, list, fail)).toMatchObject({
      result: { old: true },
      problem: down,
    })
  })
})
