import { sql } from '@payloadcms/db-postgres/drizzle'
import type { analyticsadmin_v1alpha } from 'googleapis/build/src/apis/analyticsadmin'
import type { analyticsdata_v1beta } from 'googleapis/build/src/apis/analyticsdata'
import type { Payload } from 'payload'

import { additive, ga4Columns, metricNames, type Ga4Dataset, type Metric } from '@/lib/planner/ga4'
import { zoneOf } from '@/lib/sync/runs'
import { readAnnotations, type Annotation } from '@/mcp/ga4/annotations'
import type { Ga4Property } from '@/payload-types'

import { missingIn, periodIn, savedDays, type Range } from './period'
import { MOST } from './words'

type Numbers = Record<Metric, number>
const nothing = Object.fromEntries(metricNames.map((name) => [name, 0])) as Numbers
const sums = sql.join(
  metricNames.map(
    (name) =>
      sql`coalesce(sum(${sql.identifier(ga4Columns[name])}), 0)::float8 as ${sql.identifier(name)}`,
  ),
  sql`, `,
)
/**
 * Users and sessions don't add up over days: someone who comes back is one user, and a visit past
 * midnight counts on both days. So they become the average of one day, and the rest stays a total.
 */
const perDay = (numbers: Numbers, days: number) =>
  Object.fromEntries(
    metricNames.map((name) => [
      name,
      additive.includes(name) ? numbers[name] : numbers[name] / Math.max(days, 1),
    ]),
  ) as Numbers

export type Moved = { name: string; now: Numbers; change: number; gone: boolean }

/** Everything saved about a GA4 property, for its page. Like the Search Console one, it never asks Google. */
export async function loadAnalyticsData(
  payload: Payload,
  property: Pick<Ga4Property, 'id' | 'timeZone'>,
  asked: { days?: string },
  now = new Date(),
) {
  const { drizzle } = payload.db
  const saved = await savedDays(payload, 'ga4', property.id)
  const total = saved.get('total')
  if (!total) return null
  const { points, ...period } = periodIn(total, zoneOf(property as Ga4Property), asked.days, now)
  const { step, length, range, before, compared } = period
  const these = (dataset: Ga4Dataset, { from, to }: Range) =>
    sql`property_id = ${property.id} and dataset = ${dataset} and date between ${from} and ${to}`

  const whole = async (within: Range) => {
    const { rows } = await drizzle.execute(
      sql`select ${sums} from ga4_rows where ${these('total', within)}`,
    )
    return perDay(rows[0] as Numbers, length - missingIn(total, within))
  }
  const spots = async (within: Range) => {
    const { rows } = await drizzle.execute(sql`
      select (${within.to}::date - date) / ${step}::int as back, ${sums}
      from ga4_rows where ${these('total', within)} group by 1`)
    return new Map(
      (rows as (Numbers & { back: number })[]).map(({ back, ...row }) => [back, perDay(row, step)]),
    )
  }
  /** Ranked by views, the number that does add up. */
  const ranking = async (dataset: Ga4Dataset) => {
    const missing = missingIn(saved.get(dataset), range)
    const both = !missing && !missingIn(saved.get(dataset), before)
    // ponytail: every name of both periods is read and sorted here. Do it in SQL if that gets slow.
    const { rows } = await drizzle.execute(sql`
      select value as name, date >= ${range.from} as recent, ${sums} from ga4_rows
      where ${these(dataset, { from: both ? before.from : range.from, to: range.to })}
      group by 1, 2`)
    const found = new Map<string, { now: Numbers; before: number }>()
    for (const { name, recent, ...row } of rows as (Numbers & {
      name: string
      recent: boolean
    })[]) {
      const one = found.get(name) ?? { now: nothing, before: 0 }
      found.set(
        name,
        recent
          ? { ...one, now: perDay(row, length - missing) }
          : { ...one, before: row.screenPageViews },
      )
    }
    const all = [...found].map(([name, { now, before }]): Moved => ({
      name,
      now,
      change: both ? now.screenPageViews - before : 0,
      gone: now === nothing,
    }))
    const views = ({ now }: Moved) => now.screenPageViews
    all.sort((a, b) => views(b) - views(a) || b.now.sessions - a.now.sessions)
    // The top ones and those that moved most, as one list. The page sorts it into the three.
    const moved = all.filter(({ change }) => change).sort((a, b) => b.change - a.change)
    const some = new Set([...all.slice(0, MOST), ...moved.slice(0, MOST), ...moved.slice(-MOST)])
    return { missing, compared: both, rows: all.filter((one) => some.has(one)) }
  }

  const [figures, earlier, line, channels, sources, pages, countries, devices, counted, notes, streams] = // prettier-ignore
    await Promise.all([
      whole(range),
      compared ? whole(before) : null,
      points(spots, nothing),
      ranking('channel'),
      ranking('source_medium'),
      ranking('landing_page'),
      ranking('country'),
      ranking('device'),
      loadCounted(payload, property.id),
      latest<{ all: Annotation[] }>(payload, property.id, 'annotations'),
      latest<{ streams: analyticsadmin_v1alpha.Schema$GoogleAnalyticsAdminV1alphaDataStream[] }>(
        payload,
        property.id,
        'property_details',
      ),
    ])
  return {
    ...period,
    figures,
    earlier,
    points: line,
    channels,
    sources,
    pages,
    countries,
    devices,
    counted,
    annotations: notes && { fetchedAt: notes.fetchedAt, list: readAnnotations(notes.result.all) },
    streams: streams && {
      fetchedAt: streams.fetchedAt,
      list: streams.result.streams.map(({ displayName, type, ...stream }) => ({
        name: displayName ?? 'No name',
        app: type !== 'WEB_DATA_STREAM',
        at:
          stream.webStreamData?.defaultUri ??
          stream.androidAppStreamData?.packageName ??
          stream.iosAppStreamData?.bundleId ??
          '',
      })),
    },
  }
}
export type AnalyticsData = NonNullable<Awaited<ReturnType<typeof loadAnalyticsData>>>
export type AnalyticsRanking = AnalyticsData['channels']

/** Google's own numbers for a whole period, which the sync and AI apps have saved. */
async function loadCounted(payload: Payload, property: number) {
  const { rows } = await payload.db.drizzle.execute(sql`
    select distinct on (date_end, date_start) date_start::text as "from", date_end::text as "to", result
    from report_cache
    where source = 'ga4' and property_ref = ${property} and kind = 'report' and final
      and jsonb_array_length(request->'dimensions') = 0
      and jsonb_array_length(request->'dateRanges') = 1
      and not request ? 'dimensionFilter' and not request ? 'metricFilter'
    order by date_end desc, date_start, jsonb_array_length(request->'metrics') desc
    limit 12`)
  const reports = rows as (Range & { result: analyticsdata_v1beta.Schema$RunReportResponse })[]
  return reports.map(({ from, to, result }) => ({
    from,
    to,
    numbers: Object.fromEntries(
      (result.metricHeaders ?? []).map(({ name }, i) => [
        name!,
        Number(result.rows?.[0]?.metricValues?.[i].value ?? 0),
      ]),
    ) as Partial<Numbers>,
  }))
}

/** The last saved answer of a kind that has only one. */
async function latest<T>(
  payload: Payload,
  property: number,
  kind: 'annotations' | 'property_details',
) {
  const { rows } = await payload.db.drizzle.execute(sql`
    select result, fetched_at as "fetchedAt" from report_cache
    where source = 'ga4' and property_ref = ${property} and kind = ${kind}
    order by fetched_at desc limit 1`)
  if (!rows.length) return null
  const { result, fetchedAt } = rows[0] as { result: T; fetchedAt: string }
  return { result, fetchedAt: new Date(fetchedAt).toISOString() }
}
