import { and, eq, sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { analyticsdata_v1beta } from 'googleapis/build/src/apis/analyticsdata'
import type { Payload } from 'payload'

import { ToolError } from '@/mcp/tool'
import type { Ga4Row as Saved } from '@/payload-types'

import { dateIn, isFinal, lastMonth, OLDEST_GA4_DATE } from '../dates'
import { askGa4, askGa4With, type Ga4Asking } from './askGa4'
import { ensureDates, reasonOf, type Origin } from './ensure'
import { report } from './reportCache'

export type Ga4Dataset = Saved['dataset']
/** What each saved dataset is broken down by, in Google's words. */
export const ga4Datasets: Record<Ga4Dataset, string | null> = {
  total: null,
  channel: 'sessionDefaultChannelGroup',
  source_medium: 'sessionSourceMedium',
  landing_page: 'landingPage',
  country: 'country',
  device: 'deviceCategory',
}

/** The saved metrics and their columns. */
export const ga4Columns = {
  activeUsers: 'active_users',
  newUsers: 'new_users',
  sessions: 'sessions',
  engagedSessions: 'engaged_sessions',
  screenPageViews: 'screen_page_views',
  keyEvents: 'key_events',
  userEngagementDuration: 'user_engagement_duration',
} as const
export type Metric = keyof typeof ga4Columns
export const metricNames = Object.keys(ga4Columns) as Metric[]
/** The ones that add up over days. A person who comes back is one user, and a visit past midnight counts on both days. */
export const additive = ['newUsers', 'screenPageViews', 'keyEvents', 'userEngagementDuration']

export type Ga4Need = Ga4Asking & { timeZone: string; from: string; to: string }
export type Order = { field: string; desc: boolean }
export type Ga4Question = {
  dimensions: string[]
  metrics: string[]
  orders: Order[]
  dimensionFilter?: analyticsdata_v1beta.Schema$FilterExpression
  metricFilter?: analyticsdata_v1beta.Schema$FilterExpression
}

/**
 * The saved dataset that answers this question, if one does. Over several days only metrics that add
 * up can come from daily rows. The rest need Google's own number for the exact range.
 */
export function ga4DatasetFor(
  { dimensions, metrics, dimensionFilter, metricFilter }: Ga4Question,
  { from, to }: { from: string; to: string },
) {
  // ponytail: a filter always asks Google. Read filtered rows from history if that gets asked a lot.
  if (dimensionFilter || metricFilter) return
  const perDay = dimensions.includes('date') || from === to
  if (!metrics.every((name) => name in ga4Columns && (perDay || additive.includes(name)))) return
  const others = dimensions.filter((name) => name !== 'date')
  if (others.length > 1) return
  const all = Object.entries(ga4Datasets) as [Ga4Dataset, string | null][]
  return all.find(([, dimension]) => dimension === (others[0] ?? null))?.[0]
}

const PAGE = 100_000 // rows in one answer, Google allows 250,000
type Row = Omit<Saved, 'id' | 'property' | 'updatedAt' | 'createdAt'> & { property: number }

/** Google writes 20261201. */
const plainDate = (text: string) => text.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')
/** Rows that Google withheld: rolled into "(other)", or few enough people to recognise someone. */
const incomplete = (answer: analyticsdata_v1beta.Schema$RunReportResponse) =>
  Boolean(answer.metadata?.dataLossFromOtherRow || answer.metadata?.subjectToThresholding)

/** Makes sure history holds these dates. See `ensureDates`. */
export async function ensureGa4(payload: Payload, need: Ga4Need & { dataset: Ga4Dataset }) {
  const { property, propertyId, dataset, timeZone } = need
  const t = payload.db.tables.ga4_rows
  const dimension = ga4Datasets[dataset]
  const names = ['date', ...(dimension ? [dimension] : [])]
  return ensureDates<Row>(payload, need, {
    source: 'ga4',
    property,
    dataset,
    timeZone,
    oldest: OLDEST_GA4_DATE,
    limits: 'Google Analytics 4 started in August 2019',
    fetch: async (auth, { from, to }, onCall) => {
      const rows: Row[] = []
      let cut = false
      for (let offset = 0; ; offset += PAGE) {
        const requestBody = {
          dateRanges: [{ startDate: from, endDate: to }],
          dimensions: names.map((name) => ({ name })),
          metrics: metricNames.map((name) => ({ name })),
          orderBys: names.map((dimensionName) => ({ dimension: { dimensionName } })), // or pages overlap
          limit: String(PAGE),
          offset: String(offset),
          returnPropertyQuota: true,
        }
        const answer = await askGa4With(payload, auth, { ...need, onCall }, ({ data }, options) =>
          data.properties.runReport({ property: propertyId, requestBody }, options),
        )
        cut ||= incomplete(answer)
        for (const { dimensionValues, metricValues } of answer.rows ?? []) {
          const numbers = metricNames.map((name, i) => [name, Number(metricValues?.[i].value ?? 0)])
          rows.push({
            property,
            dataset,
            date: plainDate(dimensionValues![0].value!),
            value: dimensionValues![1]?.value ?? '',
            ...(Object.fromEntries(numbers) as Record<Metric, number>),
          })
        }
        if ((answer.rows?.length ?? 0) < PAGE) return { rows, cut: () => cut }
      }
    },
    table: t,
    these: and(eq(t.property, property), eq(t.dataset, dataset))!,
    // The old rows of these dates are gone by now, so there is nothing to overwrite.
    save: async (tx, rows) => {
      for (let i = 0; i < rows.length; i += 2_000)
        await tx.insert(t).values(rows.slice(i, i + 2_000))
    },
  })
}

/** Google's usual order: by date when that is all there is, else the biggest numbers first. */
export const defaultOrder = ({
  dimensions,
  metrics,
}: Pick<Ga4Question, 'dimensions' | 'metrics'>) =>
  dimensions.length === 1 && dimensions[0] === 'date'
    ? [{ field: 'date', desc: false }]
    : [{ field: metrics[0], desc: true }]

type Answer = Record<string, string | number>

/** Reads saved rows. Call `ensureGa4` for the same dates first, and `ga4DatasetFor` before that. */
export async function readGa4(
  payload: Payload,
  need: Ga4Need & { dataset: Ga4Dataset },
  { dimensions, metrics, orders }: Ga4Question,
  { limit, offset }: { limit: number; offset: number },
) {
  const comma = (parts: SQL[]) => sql.join(parts, sql`, `)
  const as = (name: string) => sql`${sql.identifier(name)}`
  const source = (name: string) => as(name === 'date' ? 'date' : 'value')
  const sum = (name: string) => sql`coalesce(sum(${as(ga4Columns[name as Metric])}), 0)::float8`
  const { rows } = await payload.db.drizzle.execute(sql`
    select ${comma([
      ...dimensions.map((name) => sql`${source(name)}::text as ${as(name)}`),
      ...metrics.map((name) => sql`${sum(name)} as ${as(name)}`),
    ])}
    from ga4_rows
    where property_id = ${need.property} and dataset = ${need.dataset}
      and date between ${need.from} and ${need.to}
    ${dimensions.length ? sql`group by ${comma(dimensions.map(source))}` : sql``}
    having ${sql.join(
      metrics.map((name) => sql`${sum(name)} <> 0`), // Google leaves out rows with only zeros
      sql` or `,
    )}
    order by ${comma([
      ...orders.map(({ field, desc }) =>
        dimensions.includes(field)
          ? sql`${source(field)} ${desc ? sql`desc` : sql`asc`}`
          : sql`${sum(field)} ${desc ? sql`desc` : sql`asc`}`,
      ),
      ...dimensions.map(source), // ties, so that pages never overlap
    ])}
    limit ${limit} offset ${offset}`)
  return rows as Answer[]
}

const MOST = 25_000 // rows of one saved report

type Range = { from: string; to: string }

/** One report with every saved metric. It answers any question about this breakdown and these dates. */
const wide = (dataset: Ga4Dataset): Ga4Question => {
  const dimension = ga4Datasets[dataset]
  const dimensions = dimension ? [dimension] : []
  return { dimensions, metrics: metricNames, orders: [{ field: 'sessions', desc: true }] }
}

/**
 * Google's own numbers for exactly these dates, saved. For what the daily rows can't answer. A
 * standard breakdown is answered from its wide report, which sync has ready for last month.
 */
export async function ga4Report(
  payload: Payload,
  need: Ga4Asking & { timeZone: string },
  question: Ga4Question,
  ranges: Range[],
) {
  const { dimensions, metrics, orders, dimensionFilter, metricFilter } = question
  const datasets = Object.entries(ga4Datasets) as [Ga4Dataset, string | null][]
  const dataset = datasets.find(([, name]) => name === (dimensions[0] ?? null))?.[0]
  const standard =
    dataset &&
    ranges.length === 1 &&
    dimensions.length < 2 &&
    !dimensionFilter &&
    !metricFilter &&
    metrics.every((name) => name in ga4Columns)
  if (!standard) return askReport(payload, need, question, ranges)
  const all = await askReport(payload, need, wide(dataset), ranges)
  // Cut off, so the rows this question is about may be missing.
  if (all.more) return askReport(payload, need, question, ranges)
  const rows = all.rows
    .filter((row) => metrics.some((name) => row[name])) // Google leaves out rows with only zeros
    .sort((a, b) => {
      for (const { field, desc } of orders) {
        if (a[field] !== b[field]) return a[field] < b[field] === desc ? 1 : -1
      }
      return 0
    })
    .map((row) => Object.fromEntries([...dimensions, ...metrics].map((name) => [name, row[name]])))
  return { ...all, rows }
}

/** Has last month's report ready, so "sessions by channel last month" needs no call to Google. */
export const saveLastMonth = (payload: Payload, need: Ga4Need & { dataset: Ga4Dataset }) =>
  askReport(payload, need, wide(need.dataset), [lastMonth(need.to)]).then(({ origin }) => origin)

async function askReport(
  payload: Payload,
  need: Ga4Asking & { timeZone: string },
  { dimensions, metrics, orders, dimensionFilter, metricFilter }: Ga4Question,
  ranges: Range[],
) {
  const today = dateIn(need.timeZone)
  const dates = ranges.map(({ from, to }) => ({ from, to: to < today ? to : today }))
  const requestBody = {
    dateRanges: dates.map(({ from, to }) => ({ startDate: from, endDate: to })),
    dimensions: dimensions.map((name) => ({ name })),
    metrics: metrics.map((name) => ({ name })),
    dimensionFilter,
    metricFilter,
    orderBys: orders.map(({ field, desc }) =>
      dimensions.includes(field)
        ? { desc, dimension: { dimensionName: field } }
        : { desc, metric: { metricName: field } },
    ),
    limit: String(MOST), // ponytail: one page. Fetch more if someone needs row 25,001 of a report.
    returnPropertyQuota: true,
  }
  let calls = 0
  const counted = {
    ...need,
    onCall: () => {
      calls++
      need.onCall?.()
    },
  }
  const from = dates.map((range) => range.from).sort()[0]
  const to = dates
    .map((range) => range.to)
    .sort()
    .at(-1)!
  const saved = await report(
    payload,
    {
      source: 'ga4',
      propertyRef: need.property,
      kind: 'report',
      request: requestBody,
      dates: { from, to, timeZone: need.timeZone },
    },
    () =>
      askGa4(payload, counted, ({ data }, options) =>
        data.properties.runReport({ property: need.propertyId, requestBody }, options),
      ),
  ).catch((error) => {
    if (need.sync) throw error
    throw new ToolError(reasonOf(error, need.signal, 'ga4'))
  })

  if (need.sync && saved.problem) throw saved.problem
  const answer = saved.result
  const heads = (answer.dimensionHeaders ?? []).map((head) => head.name!)
  const rows = (answer.rows ?? []).map(({ dimensionValues, metricValues }): Answer => {
    const names = heads.map((name, i) => {
      const value = dimensionValues?.[i].value ?? ''
      if (name === 'date') return [name, plainDate(value)]
      if (name !== 'dateRange') return [name, value]
      const range = dates[Number(value.replace('date_range_', ''))] // Google numbers the ranges
      return ['date_range', `${range.from} to ${range.to}`]
    })
    const numbers = metrics.map((name, i) => [name, Number(metricValues?.[i].value ?? 0)])
    return Object.fromEntries([...names, ...numbers])
  })
  const more = (answer.rowCount ?? 0) > rows.length
  const { dataLossFromOtherRow, subjectToThresholding, samplingMetadatas } = answer.metadata ?? {}
  const notes: string[] = []
  if (saved.problem) {
    notes.push(`${reasonOf(saved.problem, need.signal, 'ga4')} This is an older saved copy.`)
  }
  if (more)
    notes.push(
      `Google has ${answer.rowCount} rows, and this is the first ${MOST}. Narrow the question.`,
    )
  if (dataLossFromOtherRow) notes.push('Google put the smallest rows together as "(other)".')
  if (subjectToThresholding)
    notes.push('Google may have left out rows with very few people, to protect their privacy.')
  if (samplingMetadatas?.length)
    notes.push('Google worked these numbers out from a sample of the data.')
  const seen = rows.map((row) => row.date).filter(Boolean) as string[]
  const origin: Origin = {
    source: saved.fromGoogle ? 'google' : 'history',
    googleCalls: calls,
    fetchedAt: saved.fetchedAt,
    dataThrough: seen.sort().at(-1) ?? (rows.length && isFinal(to, need.timeZone) ? to : null),
    truncated: more || incomplete(answer),
    notes,
  }
  return { rows, origin, more }
}
