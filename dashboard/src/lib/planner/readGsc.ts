import { sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import type { Need } from './gsc'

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
  const { rows } = await payload.db.drizzle.execute(sql`
    select ${comma([...keys, metrics])}
    from gsc_rows
    where ${sql.join([inRange(need), ...filters.map(condition)], sql` and `)}
    ${by.length ? sql`group by ${comma(by.map((name) => sql`gsc_rows.${column(name)}`))}` : sql``}
    ${order.length ? sql`order by ${comma(order)}` : sql``}
    ${limit === undefined ? sql`` : sql`limit ${limit} offset ${offset}`}`)
  return rows as Row[]
}
