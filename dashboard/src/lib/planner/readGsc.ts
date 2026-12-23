import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { datasets, type Need } from './gsc'

export type Dimension = 'date' | 'query' | 'page' | 'country' | 'device'
export type Filter = {
  dimension: string
  operator:
    'equals' | 'notEquals' | 'contains' | 'notContains' | 'includingRegex' | 'excludingRegex'
  expression: string
}
export type Metrics = { clicks: number; impressions: number; ctr: number; position: number }
export type Row = Metrics & Partial<Record<Dimension, string>>

const column = (name: string) => sql.identifier(name)

function condition({ dimension, operator, expression }: Filter) {
  const c = column(dimension)
  // Google matches countries, devices and parts of a text in any case, whole queries and pages exactly.
  const anyCase = dimension === 'country' || dimension === 'device'
  const same = anyCase ? sql`lower(${c}) = lower(${expression})` : sql`${c} = ${expression}`
  const has = sql`strpos(lower(${c}), lower(${expression})) > 0`
  if (operator === 'equals') return same
  if (operator === 'notEquals') return sql`not ${same}`
  if (operator === 'contains') return has
  if (operator === 'notContains') return sql`not ${has}`
  throw new Error(`${operator} is not answered from rows`)
}

/**
 * Clicks and impressions add up over days. CTR is clicks over impressions, and position is weighted by
 * impressions: a day with 1,000 impressions counts more than a day with 10.
 */
export const metrics = sql`
  coalesce(sum(clicks), 0)::int as clicks,
  coalesce(sum(impressions), 0)::int as impressions,
  coalesce(sum(clicks)::float8 / nullif(sum(impressions), 0), 0) as ctr,
  coalesce(sum(position * impressions) / nullif(sum(impressions), 0), 0) as position`

export const inRange = ({ property, searchType, dataset, from, to }: Need) => sql`
  property_id = ${property} and search_type = ${searchType} and dataset = ${dataset}
  and date between ${from} and ${to}`

/** Reads saved rows, grouped. Call `ensureGsc` for the same dates first. */
export async function readGsc(
  payload: Payload,
  need: Need,
  {
    by = [],
    filters = [],
    limit,
    offset = 0,
  }: { by?: Dimension[]; filters?: Filter[]; limit?: number; offset?: number } = {},
): Promise<Row[]> {
  const comma = (parts: SQL[]) => sql.join(parts, sql`, `)
  const keys = by.map((name) => (name === 'date' ? sql`date::text as date` : sql`${column(name)}`))
  // Ties are broken by the names, so that pages of one answer never overlap. By date alone reads best
  // in time order, as Google gives it.
  const order = [
    ...(by[0] === 'date' && by.length === 1 ? [] : [sql`clicks desc`, sql`impressions desc`]),
    ...by.map((name) => sql`${column(name)}`),
  ]
  // By day and by everything the dataset has, each saved row is a group of its own.
  const asSaved = by.includes('date') && datasets[need.dataset].every((name) => by.includes(name))
  const numbers = asSaved ? sql`clicks, impressions, ctr, position` : metrics
  const { rows } = await payload.db.drizzle.execute(sql`
    select ${comma([...keys, numbers])}
    from gsc_rows
    where ${sql.join([inRange(need), ...filters.map(condition)], sql` and `)}
    ${by.length && !asSaved ? sql`group by ${comma(by.map((name) => sql`gsc_rows.${column(name)}`))}` : sql``}
    ${order.length ? sql`order by ${comma(order)}` : sql``}
    ${limit === undefined ? sql`` : sql`limit ${limit} offset ${offset}`}`)
  return rows as Row[]
}

export type Change = Partial<Record<Dimension, string>> & {
  a: Metrics
  b: Metrics
  change: {
    clicks: number
    clicks_percent: number | null
    impressions: number
    impressions_percent: number | null
    ctr: number
    position: number | null
  }
}

const moved = sql`a_clicks - b_clicks`
const orders = {
  change: { where: sql``, by: sql`abs(${moved}) desc, abs(a_impressions - b_impressions) desc` },
  falls: {
    where: sql`where a_clicks < b_clicks`,
    by: sql`${moved}, a_impressions - b_impressions`,
  },
  rises: { where: sql`where a_clicks > b_clicks`, by: sql`${moved} desc, a_impressions desc` },
  top: { where: sql`where a_impressions > 0`, by: sql`a_clicks desc, a_impressions desc` },
}
type Order = keyof typeof orders

/**
 * Two ranges side by side: `need` and `other`. `order` also picks: only falls, only rises, or all.
 * Several orders give the first rows of each in one list, sorted as "top", without reading twice.
 */
export async function compareGsc(
  payload: Payload,
  need: Need,
  /** Null when there is nothing to compare with, which counts as zeros. */
  other: { from: string; to: string } | null,
  {
    by,
    order = 'change',
    limit,
    offset = 0,
  }: { by?: Dimension; order?: Order | Order[]; limit: number; offset?: number },
): Promise<Change[]> {
  const name = by ? sql`${column(by)}` : sql`''`
  const grouped = (range: { from: string; to: string }) => sql`
    select ${name} as name, ${metrics} from gsc_rows where ${inRange({ ...need, ...range })} group by 1`
  const lists = [order].flat()
  const { rows } = await payload.db.drizzle.execute(sql`
    with a as (${grouped(need)}), b as (${other ? grouped(other) : sql`select * from a limit 0`}), both_periods as (
      select coalesce(a.name, b.name) as name,
        coalesce(a.clicks, 0) as a_clicks, coalesce(b.clicks, 0) as b_clicks,
        coalesce(a.impressions, 0) as a_impressions, coalesce(b.impressions, 0) as b_impressions,
        coalesce(a.ctr, 0) as a_ctr, coalesce(b.ctr, 0) as b_ctr,
        coalesce(a.position, 0) as a_position, coalesce(b.position, 0) as b_position
      from a full join b on a.name = b.name
    )
    ${sql.join(
      lists.map(
        (one) => sql`(select * from both_periods ${orders[one].where}
          order by ${orders[one].by}, name limit ${limit} offset ${offset})`,
      ),
      sql` union `,
    )}
    ${lists.length > 1 ? sql`order by ${orders.top.by}, name` : sql``}`)
  const percent = (now: number, then: number) => (then ? ((now - then) / then) * 100 : null)
  return (rows as Record<string, number>[]).map((r) => ({
    ...(by && { [by]: String(r.name) }),
    a: { clicks: r.a_clicks, impressions: r.a_impressions, ctr: r.a_ctr, position: r.a_position },
    b: { clicks: r.b_clicks, impressions: r.b_impressions, ctr: r.b_ctr, position: r.b_position },
    change: {
      clicks: r.a_clicks - r.b_clicks,
      clicks_percent: percent(r.a_clicks, r.b_clicks),
      impressions: r.a_impressions - r.b_impressions,
      impressions_percent: percent(r.a_impressions, r.b_impressions),
      ctr: r.a_ctr - r.b_ctr,
      // Without impressions there is no position to compare with.
      position: r.a_impressions && r.b_impressions ? r.a_position - r.b_position : null,
    },
  }))
}
