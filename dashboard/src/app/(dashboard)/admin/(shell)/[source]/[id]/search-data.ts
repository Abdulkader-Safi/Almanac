import { sql } from '@payloadcms/db-postgres/drizzle'
import type { searchconsole_v1 } from 'googleapis/build/src/apis/searchconsole'
import type { Payload } from 'payload'

import { countryName } from '@/lib/countries'
import { addDays, dateIn, datesFrom, daysBetween, GSC_TIME_ZONE } from '@/lib/dates'
import { unsupported, type Dataset, type SearchType } from '@/lib/planner/gsc'
import {
  compareGsc,
  inRange,
  metrics,
  readGsc,
  type Change,
  type Metrics,
} from '@/lib/planner/readGsc'

/** Whole weeks, so that a period and the one before it have the same weekdays. */
export const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '28', label: 'Last 28 days' },
  { value: '91', label: 'Last 3 months' },
  { value: '182', label: 'Last 6 months' },
  { value: '364', label: 'Last 12 months' },
  { value: '483', label: 'Last 16 months' },
]
export const searchTypes: Record<SearchType, string> = {
  web: 'Web',
  image: 'Images',
  video: 'Videos',
  news: 'News tab',
  discover: 'Discover',
  googleNews: 'Google News',
}

type Range = { from: string; to: string }
/** One spot on the chart: a day, or a week in the longer periods. Null where days are missing. */
export type Point = Range & { now: Metrics | null; before: (Metrics & Range) | null }
export type Ranking = {
  missing: number
  compared: boolean
  top: Change[]
  rises: Change[]
  falls: Change[]
}

const nothing: Metrics = { clicks: 0, impressions: 0, ctr: 0, position: 0 }

/**
 * Everything saved about a Search Console property, for its page. It only reads what is there and never
 * asks Google. Null when no day of the property is saved.
 */
export async function loadSearchData(
  payload: Payload,
  { id: property, siteUrl }: { id: number; siteUrl: string },
  asked: { days?: string; type?: string },
  now = new Date(),
) {
  const { drizzle } = payload.db
  const { rows: saved } = await drizzle.execute(sql`
    select dataset, date::text as date from coverage
    where source = 'gsc' and property_ref = ${property} order by date`)
  const dates = new Map<string, Set<string>>()
  for (const { dataset, date } of saved as { dataset: string; date: string }[]) {
    if (!dates.has(dataset)) dates.set(dataset, new Set())
    dates.get(dataset)!.add(date)
  }
  const types = (Object.keys(searchTypes) as SearchType[]).filter((t) => dates.has(`${t}:total`))
  if (!types.length) return null
  const type = types.find((one) => one === asked.type) ?? types[0]
  const days = Number(periods.find(({ value }) => value === asked.days)?.value ?? 28)

  // Google is still counting the newest two days, which would look like a fall every time.
  const all = [...dates.get(`${type}:total`)!]
  const settled = addDays(dateIn(GSC_TIME_ZONE, now), -2)
  const to = all.filter((date) => date <= settled).at(-1) ?? all.at(-1)!
  // With less history than asked for, the period is as many whole weeks as there are.
  const step = days > 100 ? 7 : 1
  const have = daysBetween(all[0], to) + 1
  const length = Math.max(step, Math.min(days, Math.floor(have / step) * step))
  const range = { from: addDays(to, 1 - length), to }
  const before = { from: addDays(range.from, -length), to: addDays(range.from, -1) }

  const missing = (dataset: string, { from, to }: Range) =>
    datesFrom(from, to).filter((date) => !dates.get(`${type}:${dataset}`)?.has(date)).length
  const need = (dataset: Dataset, within: Range = range) => ({
    property,
    siteUrl,
    searchType: type,
    dataset,
    ...within,
  })
  const complete = (dataset: string) => !missing(dataset, range) && !missing(dataset, before)

  const spots = async (within: Range) => {
    const { rows } = await drizzle.execute(sql`
      select (${within.to}::date - date) / ${step}::int as back, ${metrics}
      from gsc_rows where ${inRange(need('total', within))} group by 1`)
    const found = new Map((rows as (Metrics & { back: number })[]).map((row) => [row.back, row]))
    return Array.from({ length: length / step }, (_, i) => {
      const back = length / step - 1 - i
      const end = addDays(within.to, -back * step)
      const spot = { from: addDays(end, 1 - step), to: end }
      const { clicks, impressions, ctr, position } = found.get(back) ?? nothing
      return {
        ...spot,
        now: missing('total', spot) ? null : { clicks, impressions, ctr, position },
      }
    })
  }

  const ranking = async (by: 'query' | 'page'): Promise<Ranking | null> => {
    if (unsupported(type, [by])) return null
    const compared = complete(by)
    const list = (order: 'top' | 'rises' | 'falls', limit: number) =>
      compareGsc(payload, need(by), before, { by, order, limit })
    const [top, rises, falls] = await Promise.all([
      list('top', 100),
      compared ? list('rises', 25) : [],
      compared ? list('falls', 25) : [],
    ])
    return { missing: missing(by, range), compared, top, rises, falls }
  }
  const share = async (by: 'country' | 'device', limit: number) =>
    unsupported(type, [by])
      ? null
      : {
          missing: missing(by, range),
          rows: (await readGsc(payload, need(by), { by: [by], limit })).map((row) => ({
            name: by === 'country' ? countryName(row.country!) : deviceName(row.device!),
            clicks: row.clicks,
            impressions: row.impressions,
          })),
        }

  const compared = complete('total')
  const [totals, nows, befores, queries, pages, countries, devices, [named], ai, index, sitemaps] =
    await Promise.all([
      compareGsc(payload, need('total'), before, { limit: 1 }),
      spots(range),
      compared ? spots(before) : [],
      ranking('query'),
      ranking('page'),
      share('country', 8),
      share('device', 3),
      readGsc(payload, need('query')),
      loadAi(payload, property),
      loadIndex(payload, property),
      loadSitemaps(payload, property),
    ])
  const points = nows.map((spot, i): Point => {
    const { now: numbers, from, to } = befores[i] ?? {}
    return { ...spot, before: numbers ? { ...numbers, from: from!, to: to! } : null }
  })
  return {
    types,
    type,
    days,
    range,
    before: compared ? before : null,
    missing: missing('total', range),
    totals: totals[0] ?? null,
    points,
    queries,
    pages,
    countries,
    devices,
    /** Clicks Google gives a query for. It leaves out the rare ones. */
    namedClicks: missing('query', range) ? null : (named?.clicks ?? 0),
    ai,
    index,
    sitemaps,
  }
}
export type SearchData = NonNullable<Awaited<ReturnType<typeof loadSearchData>>>

const deviceName = (device: string) => device.charAt(0) + device.slice(1).toLowerCase()

type SavedRow = { keys?: string[]; clicks?: number; impressions?: number }

/** The newest saved answers about Google's AI results. They come from questions, not from the sync. */
async function loadAi(payload: Payload, property: number) {
  const { rows } = await payload.db.drizzle.execute(sql`
    select request->'dimensions'->>0 as by, date_start::text as "from", date_end::text as "to", result
    from report_cache
    where source = 'gsc' and property_ref = ${property} and kind = 'report'
      and request->>'scope' = 'generativeAi' and request->>'type' = 'web'
      and not request ? 'dimensionFilterGroups' and jsonb_array_length(request->'dimensions') < 2
      and (request->'dimensions'->>0 is null or request->'dimensions'->>0 = 'page')
    order by date_end desc, date_start, fetched_at desc`)
  const reports = rows as (Range & { by: string | null; result: { rows: SavedRow[] } })[]
  const total = reports.find((one) => !one.by)
  if (!total) return null
  const { from, to } = total
  const pages = reports.find((one) => one.by && one.from === from && one.to === to)
  const need = { property, siteUrl: '', searchType: 'web', dataset: 'total', from, to } as const
  const { rows: found } = await payload.db.drizzle.execute(sql`
    select count(*)::int as days from coverage where source = 'gsc' and property_ref = ${property}
      and dataset = 'web:total' and date between ${from} and ${to}`)
  const whole = Number(found[0].days) === daysBetween(from, to) + 1
  const [every] = whole ? await readGsc(payload, need) : []
  return {
    from,
    to,
    clicks: total.result.rows[0]?.clicks ?? 0,
    impressions: total.result.rows[0]?.impressions ?? 0,
    /** All web clicks on the same days, or null when some of those days are missing. */
    ofClicks: every?.clicks ?? null,
    pages: (pages?.result.rows ?? []).slice(0, 5).map(({ keys, clicks, impressions }) => ({
      page: keys?.[0] ?? '',
      clicks: clicks ?? 0,
      impressions: impressions ?? 0,
    })),
  }
}

/** The last time each page was inspected, counted by what Google said, with some pages of each. */
async function loadIndex(payload: Payload, property: number) {
  const { rows } = await payload.db.drizzle.execute(sql`
    with last as (
      select distinct on (url_key) url, verdict, coalesce(coverage_state, '') as reason, fetched_at
      from url_inspections where property_id = ${property} order by url_key, fetched_at desc
    ), numbered as (
      select *, row_number() over (partition by verdict = 'PASS', reason order by url) as n from last
    )
    select coalesce(verdict = 'PASS', false) as indexed, reason, count(*)::int as pages,
      min(fetched_at) as "from", max(fetched_at) as "to",
      coalesce(array_agg(url order by url) filter (where n <= 20 and verdict is distinct from 'PASS'), '{}') as urls
    from numbered group by 1, 2 order by pages desc, reason`)
  const reasons = rows as {
    indexed: boolean
    reason: string
    pages: number
    from: string
    to: string
    urls: string[]
  }[]
  if (!reasons.length) return null
  const count = (some: typeof reasons) => some.reduce((sum, { pages }) => sum + pages, 0)
  const time = (value: string) => new Date(value).getTime()
  return {
    checked: count(reasons),
    indexed: count(reasons.filter(({ indexed }) => indexed)),
    from: new Date(Math.min(...reasons.map((one) => time(one.from)))).toISOString(),
    to: new Date(Math.max(...reasons.map((one) => time(one.to)))).toISOString(),
    left: reasons.filter(({ indexed }) => !indexed),
  }
}

async function loadSitemaps(payload: Payload, property: number) {
  const { rows } = await payload.db.drizzle.execute(sql`
    select result, fetched_at as "fetchedAt" from report_cache
    where source = 'gsc' and property_ref = ${property} and kind = 'sitemaps'
    order by fetched_at desc limit 1`)
  if (!rows.length) return null
  const { result, fetchedAt } = rows[0] as {
    result: searchconsole_v1.Schema$SitemapsListResponse
    fetchedAt: string
  }
  return {
    fetchedAt: new Date(fetchedAt).toISOString(),
    list: (result.sitemap ?? []).map((one) => ({
      url: one.path ?? '',
      pages: Number(one.contents?.find((c) => c.type === 'web')?.submitted ?? 0),
      lastRead: one.lastDownloaded ?? null,
      errors: Number(one.errors ?? 0),
      warnings: Number(one.warnings ?? 0),
    })),
  }
}
