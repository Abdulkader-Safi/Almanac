import config from '@payload-config'
import type { Client } from '@modelcontextprotocol/client'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { datesFrom } from '@/lib/dates'
import { disconnect } from '@/lib/google/connections'
import { fetchPublic } from '@/lib/oauth/fetchPublic'

import { googleSays, gscProperty, stubGoogle, wipeGoogle, type Ask } from '../googleStub'
import { ask, closeAll, connect, signIn } from '../mcpClient'

vi.mock('node:timers/promises', () => ({ setTimeout: async () => {} }))
vi.mock('@/lib/oauth/fetchPublic', async (original) => ({
  ...(await original<object>()),
  fetchPublic: vi.fn(),
}))

type Hit = { query: string; page: string; country: string; clicks: number; impressions: number; position: number } // prettier-ignore
const site_url = 'sc-domain:cedar.example'
let payload: Payload
let app: Client
let asked: Ask[]
let property: number
let connection: number
let user: { id: number; email: string }
/** What people searched on a date. */
let hits: (date: string) => Hit[]
let down: Error | null
const hit = (
  query: string,
  page: string,
  clicks: number,
  impressions = 100,
  position = 5,
): Hit => ({
  query,
  page,
  country: 'kwt',
  clicks,
  impressions,
  position,
})

/** Groups the hits the way Google does, on its own, so the tools' sums have something to match. */
function google({ startDate, endDate, dimensions = [], startRow = 0, rowLimit }: Ask) {
  if (down) throw down
  const groups = new Map<string, Hit[]>()
  for (const date of datesFrom(startDate, endDate)) {
    for (const one of hits(date)) {
      const key = JSON.stringify(
        dimensions.map((d) => (d === 'date' ? date : (one[d as 'query'] ?? 'WEB_LIGHT'))),
      )
      groups.set(key, [...(groups.get(key) ?? []), one])
    }
  }
  const rows = [...groups].map(([key, list]) => {
    const add = (of: (h: Hit) => number) => list.reduce((sum, h) => sum + of(h), 0)
    const impressions = add((h) => h.impressions)
    const clicks = add((h) => h.clicks)
    const position = add((h) => h.position * h.impressions) / impressions
    return { keys: JSON.parse(key), clicks, impressions, ctr: clicks / impressions, position }
  })
  return { rows: rows.sort((a, b) => b.clicks - a.clicks).slice(startRow, startRow + rowLimit) }
}
async function answer(name: string, args = {}) {
  const { isError, text } = await ask(app, name, { site_url, ...args })
  if (isError) throw new Error(text)
  return JSON.parse(text)
}
const lastEntry = async () =>
  (await payload.find({ collection: 'audit-log', sort: '-id', limit: 1, depth: 0 })).docs[0]

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  await wipeGoogle(payload)
  ;({ id: property, connection } = await gscProperty(payload, site_url))
  user = await signIn(payload, 'token')
  down = null
  hits = () => [hit('cedar', '/a', 4), hit('cedar', '/b', 1, 50, 8), hit('pine', '/a', 2)]
  asked = stubGoogle(google)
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

describe('gsc_search_analytics', () => {
  it('answers from Google first and from history after, and says which', async () => {
    const args = { start_date: '2026-12-01', end_date: '2026-12-10' }
    const first = await answer('gsc_search_analytics', args)
    expect(first).toEqual({
      meta: {
        source: 'google',
        fetchedAt: '2026-12-22T20:00:00.000Z',
        dataThrough: '2026-12-10',
        truncated: false,
        nextCursor: null,
      },
      start_date: '2026-12-01',
      end_date: '2026-12-10',
      search_type: 'web',
      rows: [
        { query: 'cedar', clicks: 50, impressions: 1_500, ctr: 50 / 1_500, position: 6 },
        { query: 'pine', clicks: 20, impressions: 1_000, ctr: 0.02, position: 5 },
      ],
    })
    expect(await lastEntry()).toMatchObject({
      source: 'google',
      googleCalls: 1,
      properties: [site_url],
      outcome: 'ok',
    })
    const again = await answer('gsc_search_analytics', args)
    expect(again).toEqual({ ...first, meta: { ...first.meta, source: 'history' } })
    expect(await lastEntry()).toMatchObject({ source: 'history', googleCalls: 0 })
    expect(asked).toHaveLength(1)
  })

  it('reads dates in Pacific Time and defaults to 28 days', async () => {
    vi.setSystemTime(new Date('2026-12-22T07:00:00Z')) // still the 21st in Los Angeles
    const { start_date, end_date } = await answer('gsc_search_analytics')
    expect({ start_date, end_date }).toEqual({ start_date: '2026-11-23', end_date: '2026-12-20' })
  })

  it('uses the saved rows whenever they can answer', async () => {
    const pages = { dimensions: ['page'], filters: [{ dimension: 'query', expression: 'cedar' }] }
    const { rows } = await answer('gsc_search_analytics', pages)
    expect(rows.map((r: { page: string; clicks: number }) => [r.page, r.clicks])).toEqual([
      ['/a', 112],
      ['/b', 28],
    ])
    expect(asked[0].dimensions).toEqual(['date', 'query', 'page'])
    await answer('gsc_search_analytics', { dimensions: ['date', 'page', 'query'] })
    await answer('gsc_search_analytics', { dimensions: ['query', 'page'] })
    expect(asked).toHaveLength(1)
  })

  it.each([
    [{ dimensions: ['searchAppearance'] }],
    [{ dimensions: ['page', 'country'] }],
    [{ filters: [{ dimension: 'query', operator: 'includingRegex', expression: '^ced' }] }],
  ])('saves the exact report for %j', async (what) => {
    const args = { ...what, start_date: '2026-11-01', end_date: '2026-11-30' }
    const first = await answer('gsc_search_analytics', args)
    expect(first.meta).toMatchObject({ source: 'google', dataThrough: '2026-11-30' })
    expect(first.rows[0].clicks).toBeGreaterThan(0)
    const again = await answer('gsc_search_analytics', args)
    expect(again).toEqual({ ...first, meta: { ...first.meta, source: 'history' } })
    expect(asked).toHaveLength(1)
    expect(asked[0].dimensions).not.toContain('date')
    if ('filters' in what)
      expect(asked[0].dimensionFilterGroups).toEqual([{ filters: what.filters }])
  })

  it('gives every row once over pages, also when an answer is cut to size', async () => {
    const long = 'x'.repeat(1_500)
    hits = () => Array.from({ length: 230 }, (_, i) => hit('q', `/${i}/${long}`, i % 7, 100))
    const args = { dimensions: ['page'], start_date: '2026-12-01', end_date: '2026-12-01' }
    const seen: string[] = []
    let cursor: string | undefined
    let pages = 0
    do {
      const { text } = await ask(app, 'gsc_search_analytics', {
        ...args,
        site_url,
        row_limit: 120,
        cursor,
      })
      expect(text.length).toBeLessThanOrEqual(150_000)
      const { rows, meta } = JSON.parse(text)
      seen.push(...rows.map((r: { page: string }) => r.page))
      cursor = meta.nextCursor ?? undefined
      pages++
    } while (cursor)
    expect(pages).toBe(3)
    expect(seen).toHaveLength(230)
    expect(new Set(seen).size).toBe(230)
  })

  it('refuses a cursor from another question', async () => {
    const { meta } = await answer('gsc_search_analytics', { row_limit: 1 })
    const other = { cursor: meta.nextCursor, dimensions: ['page'] }
    await expect(answer('gsc_search_analytics', other)).rejects.toThrow(/another question/)
    await expect(answer('gsc_search_analytics', { cursor: 'made-up' })).rejects.toThrow(/another/)
  })

  it.each([
    [{ start_date: '2026-02-30' }, 'start_date "2026-02-30" isn\'t a date'],
    [{ start_date: 'today', end_date: 'yesterday' }, 'is after end_date'],
    [{ start_date: '2027-01-01', end_date: '2027-01-02' }, 'is in the future'],
    [{ search_type: 'discover' }, "Google doesn't break Discover down by query."],
    [{ row_limit: 5_000 }, 'row_limit'],
    [{ dimensions: ['clicks'] }, 'dimensions'],
  ])('explains what is wrong with %j', async (args, words) => {
    await expect(answer('gsc_search_analytics', args)).rejects.toThrow(words)
    expect(asked).toHaveLength(0)
  })

  it.each([
    [429, 'quota for this property is used up, try again in 15 minutes'],
    [400, 'Google refused the request: no'],
    [503, "The Search Console API didn't answer"],
  ])('says it in plain words when Google answers %i', async (status, words) => {
    down = googleSays(status)
    for (const dimensions of [['query'], ['page', 'country']]) {
      await expect(answer('gsc_search_analytics', { dimensions })).rejects.toThrow(words)
    }
    expect(await lastEntry()).toMatchObject({
      outcome: 'error',
      googleCalls: status === 400 ? 1 : 3,
    })
  })

  it('answers from history while Google is down', async () => {
    const args = { start_date: '2026-12-10', end_date: '2026-12-22' }
    await answer('gsc_search_analytics', args)
    vi.setSystemTime(new Date('2026-12-22T22:00:00Z'))
    down = googleSays(503)
    const { meta, rows } = await answer('gsc_search_analytics', args)
    expect(meta.source).toBe('history')
    expect(meta.notes).toEqual([expect.stringContaining('may be out of date: 2026-12-15 to')])
    expect(rows).toHaveLength(2)
  })
})

describe('results from AI answers', () => {
  const ai = { scope: 'generativeAi', start_date: '2026-12-01', end_date: '2026-12-10' }

  it('asks Google for them apart from the rest, once, and gives no position', async () => {
    asked = stubGoogle((one) => {
      const { rows } = google(one)
      return { rows: one.scope ? rows.map((row) => ({ ...row, position: undefined })) : rows }
    })
    const first = await answer('gsc_search_analytics', ai)
    expect(first).toMatchObject({ scope: 'generativeAi', meta: { source: 'google' } })
    expect(first.rows[0]).toEqual({
      page: '/a',
      clicks: 60,
      impressions: 2_000,
      ctr: 0.03,
      position: null,
    })
    expect(asked).toMatchObject([{ scope: 'generativeAi', type: 'web', dimensions: ['page'] }])
    const again = await answer('gsc_search_analytics', ai)
    expect(again.meta.source).toBe('history')
    // The same question about everything is another question.
    const all = await answer('gsc_search_analytics', { ...ai, scope: 'overall', dimensions: ['page'] }) // prettier-ignore
    expect(all.rows[0].position).toBe(5)
    expect(asked).toHaveLength(2)
    expect(asked[1]).not.toHaveProperty('scope')
  })

  it('says what Google leaves out', async () => {
    const wrong = (args: object) => answer('gsc_search_analytics', { ...ai, ...args })
    await expect(wrong({ dimensions: ['query'] })).rejects.toThrow("doesn't say which queries")
    const filters = [{ dimension: 'query', expression: 'cedar' }]
    await expect(wrong({ filters })).rejects.toThrow("doesn't say which queries")
    await expect(wrong({ search_type: 'image' })).rejects.toThrow('web, webMultimodal, discover')
    expect(asked).toHaveLength(0)
    const early = await wrong({ start_date: '2026-05-01' })
    expect(early.meta.notes).toEqual(['Google has AI results only since 2026-05-18.'])
  })

  it('answers about Google Lens, without queries', async () => {
    const lens = { search_type: 'webMultimodal', dimensions: ['page'] }
    const { rows } = await answer('gsc_search_analytics', lens)
    expect(rows).toHaveLength(2)
    expect(asked).toMatchObject([{ type: 'webMultimodal', dimensions: ['page'] }])
    await expect(
      answer('gsc_search_analytics', { ...lens, dimensions: ['query'] }),
    ).rejects.toThrow("Google doesn't break Google Lens and Circle to Search down by query.")
  })
})

describe('gsc_performance_overview', () => {
  it('gives true totals and each day', async () => {
    const args = { start_date: '2026-12-01', end_date: '2026-12-03' }
    const { totals, daily } = await answer('gsc_performance_overview', args)
    expect(totals).toEqual({ clicks: 21, impressions: 750, ctr: 21 / 750, position: 5.6 })
    expect(daily.map((d: { date: string }) => d.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ])
    expect(daily[0]).toMatchObject({ clicks: 7, impressions: 250 })
    expect(asked[0].dimensions).toEqual(['date'])
  })

  it('gives zeros, not nothing, for a property without searches', async () => {
    hits = () => []
    const { meta, totals, daily } = await answer('gsc_performance_overview')
    expect(meta.dataThrough).toBeNull()
    expect(totals).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: 0 })
    expect(daily).toEqual([])
  })
})

describe('gsc_compare_periods', () => {
  const periods = {
    period_a: { start_date: '2026-11-08', end_date: '2026-11-14' },
    period_b: { start_date: '2026-11-01', end_date: '2026-11-07' },
  }
  beforeEach(() => {
    hits = (date) =>
      date >= '2026-11-08'
        ? [hit('cedar', '/a', 1, 100, 6), hit('new', '/n', 5, 50, 2)]
        : [hit('cedar', '/a', 4, 100, 4), hit('gone', '/g', 1, 10, 9)]
  })

  it('puts both values and the change in every row, biggest first', async () => {
    const { rows } = await answer('gsc_compare_periods', { ...periods, dimension: 'query' })
    expect(rows.map((r: { query: string }) => r.query)).toEqual(['new', 'cedar', 'gone'])
    expect(rows[1]).toEqual({
      query: 'cedar',
      a: { clicks: 7, impressions: 700, ctr: 0.01, position: 6 },
      b: { clicks: 28, impressions: 700, ctr: 0.04, position: 4 },
      change: {
        clicks: -21,
        clicks_percent: -75,
        impressions: 0,
        impressions_percent: 0,
        ctr: -0.03,
        position: 2,
      },
    })
    expect(rows[0].change).toMatchObject({ clicks: 35, clicks_percent: null, position: null })
    expect(rows[2].change).toMatchObject({ clicks: -7, clicks_percent: -100, position: null })
  })

  it('compares totals when no dimension is given', async () => {
    const { rows, meta } = await answer('gsc_compare_periods', periods)
    expect(rows).toEqual([
      expect.objectContaining({
        a: expect.objectContaining({ clicks: 42 }),
        b: expect.objectContaining({ clicks: 35 }),
      }),
    ])
    expect(rows[0]).not.toHaveProperty('query')
    expect(meta).not.toHaveProperty('notes')
  })

  it('pages, and warns about days Google is still counting', async () => {
    const args = {
      period_a: { start_date: '7daysAgo', end_date: 'today' },
      period_b: { start_date: '2026-11-01', end_date: '2026-11-07' },
      dimension: 'query',
      row_limit: 2,
    }
    const { meta, rows } = await answer('gsc_compare_periods', args)
    expect(meta.notes).toEqual([expect.stringContaining('still counting')])
    const next = await answer('gsc_compare_periods', { ...args, cursor: meta.nextCursor })
    expect([...rows, ...next.rows]).toHaveLength(3)
    expect(next.meta.nextCursor).toBeNull()
  })
})

describe('gsc_page_queries', () => {
  it('gives the queries of a page, and the pages of a query', async () => {
    const args = { start_date: '2026-12-01', end_date: '2026-12-02' }
    const { rows } = await answer('gsc_page_queries', { ...args, page: '/a' })
    expect(rows).toMatchObject([
      { query: 'cedar', clicks: 8 },
      { query: 'pine', clicks: 4 },
    ])
    const other = await answer('gsc_page_queries', { ...args, query: 'cedar' })
    expect(other.rows).toMatchObject([
      { page: '/a', clicks: 8, position: 5 },
      { page: '/b', clicks: 2, position: 8 },
    ])
    expect(other.meta.source).toBe('history')
    expect(asked).toHaveLength(1)
  })

  it('wants one of the two', async () => {
    await expect(answer('gsc_page_queries')).rejects.toThrow('Give either page or query.')
    await expect(answer('gsc_page_queries', { page: '/a', query: 'q' })).rejects.toThrow('either')
  })
})

describe('gsc_traffic_drop', () => {
  it('finds the pages and queries that lost the most against the period before', async () => {
    hits = (date) =>
      date >= '2026-11-08'
        ? [hit('cedar', '/a', 1), hit('pine', '/p', 9), hit('oak', '/o', 2)]
        : [hit('cedar', '/a', 9), hit('pine', '/p', 3), hit('oak', '/o', 3)]
    const args = { start_date: '2026-11-08', end_date: '2026-11-14' }
    const found = await answer('gsc_traffic_drop', args)
    expect(found.period_b).toEqual({ start_date: '2026-11-01', end_date: '2026-11-07' })
    expect(found.totals.change).toMatchObject({ clicks: -21 })
    const lost = (rows: { change: { clicks: number } }[]) => rows.map((r) => r.change.clicks)
    expect(found.pages.map((p: { page: string }) => p.page)).toEqual(['/a', '/o'])
    expect(found.queries.map((q: { query: string }) => q.query)).toEqual(['cedar', 'oak'])
    expect(lost(found.pages)).toEqual([-56, -7])
    expect(asked).toHaveLength(3)
    await answer('gsc_traffic_drop', args)
    expect(asked).toHaveLength(3)
  })

  it('leaves queries out for Discover, which has none', async () => {
    const { queries, pages } = await answer('gsc_traffic_drop', { search_type: 'discover' })
    expect(queries).toBeNull()
    expect(pages).toEqual([])
  })
})

describe('gsc_property_details', () => {
  it('shows type, permission and history without asking Google', async () => {
    const before = await answer('gsc_property_details')
    expect(before).toMatchObject({ type: 'domain', permission: 'siteOwner', history: null })
    await answer('gsc_performance_overview', { start_date: '2026-12-01', end_date: '2026-12-05' })
    const after = await answer('gsc_property_details')
    expect(after.history).toEqual({ from: '2026-12-01', to: '2026-12-05' })
    expect(asked).toHaveLength(1)
  })
})

describe('sitemaps', () => {
  const sitemap_url = 'https://cedar.example/sitemap.xml'
  // As Google sends it: counts are text.
  const sitemap = {
    path: sitemap_url,
    lastSubmitted: '2026-10-01T08:00:00.000Z',
    isPending: false,
    isSitemapsIndex: false,
    type: 'sitemap',
    lastDownloaded: '2026-12-20T03:11:00.000Z',
    warnings: '2',
    errors: '1',
    contents: [{ type: 'web', submitted: '140', indexed: '0' }],
  }
  const shown = {
    sitemap_url,
    type: 'sitemap',
    is_index: false,
    is_pending: false,
    submitted: '2026-10-01T08:00:00.000Z',
    last_read: '2026-12-20T03:11:00.000Z',
    errors: 1,
    warnings: 2,
    urls: [{ type: 'web', count: 140 }],
  }
  beforeEach(() => {
    asked = stubGoogle(({ url }) => {
      if (down) throw down
      return url.endsWith('/sitemaps') ? { sitemap: [sitemap] } : sitemap
    })
  })

  it('lists them and shows one, asking Google once a day', async () => {
    for (const source of ['google', 'history']) {
      const list = await answer('gsc_list_sitemaps')
      expect(list).toMatchObject({ meta: { source }, sitemaps: [shown] })
      const one = await answer('gsc_sitemap_details', { sitemap_url })
      expect(one).toMatchObject({ meta: { source }, sitemap: shown })
    }
    expect(asked).toHaveLength(2)
    vi.setSystemTime(new Date('2026-12-23T20:00:00Z'))
    down = googleSays(503)
    const { meta, sitemaps } = await answer('gsc_list_sitemaps')
    expect(sitemaps).toEqual([shown])
    expect(meta).toMatchObject({
      source: 'history',
      fetchedAt: '2026-12-22T20:00:00.000Z',
      notes: [expect.stringContaining('This is an older saved copy.')],
    })
  })

  it('says when there is none', async () => {
    asked = stubGoogle(({ url }) => {
      if (url.endsWith('/sitemaps')) return {}
      throw googleSays(404)
    })
    expect((await answer('gsc_list_sitemaps')).sitemaps).toEqual([])
    await expect(answer('gsc_sitemap_details', { sitemap_url })).rejects.toThrow('has no sitemap')
    const wrong = answer('gsc_sitemap_details', { sitemap_url: 'file:///etc/passwd' })
    await expect(wrong).rejects.toThrow('sitemap_url')
  })
})

describe('URL inspection', () => {
  const url = (path: string) => `https://www.cedar.example/${path}`
  const good = {
    verdict: 'PASS',
    coverageState: 'Submitted and indexed',
    robotsTxtState: 'ALLOWED',
    indexingState: 'INDEXING_ALLOWED',
    pageFetchState: 'SUCCESSFUL',
    lastCrawlTime: '2026-12-19T10:00:00Z',
    crawledAs: 'MOBILE',
  }
  const issue = { severity: 'ERROR', issueMessage: 'Missing field "name"' }
  const items = [{ issues: [issue] }, { issues: [issue] }]
  const pages: Record<string, object> = {
    good: {
      mobileUsabilityResult: { verdict: 'VERDICT_UNSPECIFIED' },
      indexStatusResult: { ...good, googleCanonical: url('good'), userCanonical: url('good') },
    },
    hidden: {
      indexStatusResult: {
        ...good,
        verdict: 'NEUTRAL',
        coverageState: 'Excluded by noindex',
        indexingState: 'BLOCKED_BY_META_TAG',
      },
    },
    copy: {
      indexStatusResult: { ...good, googleCanonical: url('good'), userCanonical: url('copy') },
    },
    rich: {
      indexStatusResult: good,
      richResultsResult: {
        verdict: 'FAIL',
        detectedItems: [{ richResultType: 'Product', items }],
      },
    },
  }
  type Inspect = Ask & { inspectionUrl: string }
  beforeEach(() => {
    asked = stubGoogle((ask) => {
      const page = pages[(ask as Inspect).inspectionUrl.split('/').at(-1)!]
      if (down || !page) throw down ?? googleSays(503)
      return { inspectionResult: page }
    })
  })
  const saved = () => payload.count({ collection: 'url-inspections' })

  it('asks once a day for a URL and keeps every inspection', async () => {
    const first = await answer('gsc_inspect_url', { url: url('good') })
    expect(first).toMatchObject({
      meta: { source: 'google' },
      inspection: {
        verdict: 'PASS',
        last_crawl: '2026-12-19T10:00:00Z',
        mobile_usability: null,
        rich_results: null,
      },
      problems: [],
    })
    vi.setSystemTime(new Date('2026-12-23T19:59:00Z'))
    const again = await answer('gsc_inspect_url', { url: url('good') })
    expect(again).toMatchObject({ meta: { source: 'history' }, inspection: first.inspection })
    expect(asked).toHaveLength(1)
    vi.setSystemTime(new Date('2026-12-23T20:00:00Z'))
    await answer('gsc_inspect_url', { url: url('good') })
    expect(asked).toHaveLength(2)
    expect(await saved()).toEqual({ totalDocs: 2 })
    vi.setSystemTime(new Date('2026-12-25T20:00:00Z'))
    down = googleSays(503)
    const { meta } = await answer('gsc_inspect_url', { url: url('good') })
    expect(meta.notes).toEqual([expect.stringContaining('older saved copy')])
  })

  it('inspects several, tells how far it is, and sums up the problems', async () => {
    await answer('gsc_inspect_url', { url: url('good') })
    const urls = ['good', 'hidden', 'copy', 'rich', 'down'].map(url)
    urls.push('https://cedar.example.evil.example/', urls[0])
    const steps: number[] = []
    const { content } = await app.callTool(
      { name: 'gsc_inspect_urls', arguments: { site_url, urls } },
      { onprogress: ({ progress, total }) => void steps.push(progress / total!) },
    )
    const found = JSON.parse((content as { text: string }[])[0].text)
    expect(found.meta.source).toBe('mixed')
    expect(found.inspections.map((one: { url: string }) => one.url)).toEqual(urls.slice(0, 6))
    expect(found.inspections[3].rich_results.items).toEqual([
      { type: 'Product', count: 2, issues: ['ERROR: Missing field "name"'] },
    ])
    expect(found.inspections[4].error).toMatch(/didn't answer/)
    expect(found.inspections[5].error).toBe("This URL isn't part of the property.")
    expect(found.summary).toEqual({
      inspected: 4,
      indexed: 3,
      failed: 2,
      problems: [
        { problem: 'Excluded by noindex', urls: [url('hidden')] },
        { problem: 'Blocked by noindex', urls: [url('hidden')] },
        { problem: 'Google chose another canonical', urls: [url('copy')] },
        { problem: 'Rich results have errors', urls: [url('rich')] },
      ],
    })
    expect(steps).toHaveLength(6)
    expect(steps.at(-1)).toBe(1)
    expect(asked).toHaveLength(1 + 3 + 3) // the one that is down is tried three times
  })

  describe('of a whole sitemap', () => {
    const sitemap_url = url('sitemap.xml')
    const status = (args = {}) => answer('gsc_index_status', { sitemap_url, ...args })
    const lists = (...names: string[]) =>
      vi
        .mocked(fetchPublic)
        .mockResolvedValue(
          Buffer.from(names.map((name) => `<url><loc>${url(name)}</loc></url>`).join('')),
        )

    it('gives totals for each reason and the pages with problems first', async () => {
      lists('good', 'hidden', 'copy', 'rich')
      const first = await status()
      expect(first).toMatchObject({
        meta: { source: 'google', nextCursor: null },
        summary: {
          listed: 4,
          inspected: 4,
          indexed: 3,
          not_indexed: 1,
          remaining: 0,
          reasons: [{ pages: 3 }, { reason: 'Excluded by noindex', pages: 1 }],
        },
      })
      expect(first.rows[0]).toMatchObject({
        url: url('hidden'),
        problems: ['Excluded by noindex', 'Blocked by noindex'],
      })
      expect(first.rows.at(-1).url).toBe(url('good'))
      expect(asked).toHaveLength(4)

      vi.setSystemTime(new Date('2026-12-26T20:00:00Z'))
      const again = await status()
      expect(again).toEqual({ ...first, meta: { ...first.meta, source: 'history' } })
      expect(asked).toHaveLength(4)
      vi.setSystemTime(new Date('2026-12-30T20:00:00Z'))
      await status()
      expect(asked).toHaveLength(8)
    })

    it('goes on where the last call stopped, and pages without new inspections', async () => {
      lists('good', 'hidden', 'down')
      const first = await status({ row_limit: 1 })
      expect(first.summary).toMatchObject({ inspected: 2, remaining: 1 })
      expect(first.summary.failed).toMatchObject([{ url: url('down') }])
      const before = asked.length
      const second = await status({ row_limit: 1, cursor: first.meta.nextCursor })
      expect(second.rows).toMatchObject([{ url: url('good') }])
      expect(asked).toHaveLength(before)
      pages.down = pages.good
      expect((await status()).summary).toMatchObject({ inspected: 3, remaining: 0, failed: [] })
      expect(asked).toHaveLength(before + 1)
      delete pages.down
    })

    it('gives what it has when the inspections of the day are used up', async () => {
      lists('good', 'hidden')
      await answer('gsc_inspect_url', { url: url('good') })
      await payload.db.drizzle.execute('update quota_usage set units = 2000')
      const { meta, summary } = await status()
      expect(summary).toMatchObject({ inspected: 1, remaining: 1 })
      expect(meta.notes[0]).toContain('used up')
    })

    it('stops when nothing works', async () => {
      lists(...Array.from({ length: 60 }, (_, i) => `down${i}`))
      down = googleSays(403)
      await expect(status()).rejects.toThrow()
      expect(asked.length).toBeLessThan(35)
    })

    it('finds the sitemaps itself, and says when there is none to read', async () => {
      asked = stubGoogle(({ url }) => (url.endsWith('/sitemaps') ? { sitemap: [{ path: sitemap_url }] } : { inspectionResult: pages.good })) // prettier-ignore
      lists('good')
      expect((await answer('gsc_index_status')).summary.listed).toBe(1)
      expect(vi.mocked(fetchPublic).mock.lastCall![0]).toBe(sitemap_url)
      vi.mocked(fetchPublic).mockRejectedValue(new Error('Status 403'))
      await expect(answer('gsc_index_status')).rejects.toThrow("couldn't read the sitemap")
      const other = answer('gsc_index_status', { sitemap_url: 'https://other.example/sitemap.xml' })
      await expect(other).rejects.toThrow("isn't part of the property")
    })
  })

  it("doesn't spend an inspection on a URL of another site", async () => {
    for (const other of ['https://notcedar.example/', 'https://cedar.example.evil.example/']) {
      await expect(answer('gsc_inspect_url', { url: other })).rejects.toThrow("isn't part of")
    }
    const many = Array.from({ length: 21 }, (_, i) => url(String(i)))
    await expect(answer('gsc_inspect_urls', { urls: many })).rejects.toThrow('urls')
    expect(asked).toHaveLength(0)
  })

  it('stops at 2,000 a day', async () => {
    await answer('gsc_inspect_url', { url: url('good') })
    await payload.db.drizzle.execute('update quota_usage set units = 2000')
    await expect(answer('gsc_inspect_url', { url: url('copy') })).rejects.toThrow(
      "Google's daily URL inspection quota for this property is used up, try again after midnight Pacific Time.",
    )
    expect(asked).toHaveLength(1)
  })
})

it('gives 100 rows unless asked for more', async () => {
  hits = () => Array.from({ length: 130 }, (_, i) => hit(`q${i}`, '/a', 1))
  const { rows, meta } = await answer('gsc_search_analytics')
  expect(rows).toHaveLength(100)
  expect(meta.nextCursor).not.toBeNull()
})

it('stops answering about a property on the next call after it is unassigned', async () => {
  const give = (gscProperties: number[]) =>
    payload.update({
      collection: 'users',
      id: user.id,
      data: { role: 'user', gscProperties },
      overrideAccess: true,
    })
  await payload.create({
    collection: 'users',
    data: { name: 'B', email: 'b@example.com', password: 'correct horse', role: 'admin' },
    user: { ...user, role: 'admin', collection: 'users' } as never,
  })
  await give([property])
  await answer('gsc_performance_overview')
  await give([])
  const before = asked.length
  const next = answer('gsc_performance_overview')
  await expect(next).rejects.toThrow("This property isn't available to you")
  expect(asked).toHaveLength(before)
})

it('keeps answering from history after the Google account is disconnected', async () => {
  const args = { start_date: '2026-11-01', end_date: '2026-11-07' }
  const first = await answer('gsc_performance_overview', args)
  await disconnect(payload, connection, user)
  const again = await answer('gsc_performance_overview', args)
  expect(again).toEqual({ ...first, meta: { ...first.meta, source: 'history' } })
  const fresh = answer('gsc_performance_overview', { ...args, start_date: '2026-10-25' })
  expect((await fresh).meta.notes).toHaveLength(1)
  expect(asked).toHaveLength(1)
})

it('refuses a property that is switched off, like one that does not exist', async () => {
  const data = { enabled: false }
  await payload.update({ collection: 'gsc-properties', id: property, data })
  const words = "This property isn't available to you"
  await expect(answer('gsc_performance_overview')).rejects.toThrow(words)
  const made = { site_url: 'sc-domain:nothing.example' }
  await expect(answer('gsc_performance_overview', made)).rejects.toThrow(words)
  expect(await lastEntry()).toMatchObject({ outcome: 'denied', source: 'none', googleCalls: 0 })
  expect(asked).toHaveLength(0)
})
