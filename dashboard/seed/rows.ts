import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { addDays, dateIn } from '../src/lib/dates'
import { zoneOf, type Property } from '../src/lib/sync/runs'

export const gscSizes = { total: 1, query: 120, page: 40, country: 25, device: 3, query_page: 200 }
export const ga4Sizes = {
  total: 1,
  channel: 8,
  source_medium: 20,
  landing_page: 40,
  country: 25,
  device: 3,
}
const lists = {
  country: ['kwt', 'sau', 'are', 'qat', 'bhr', 'omn', 'egy', 'jor', 'lbn', 'gbr', 'usa', 'ind'],
  device: ['MOBILE', 'DESKTOP', 'TABLET'],
  ga4_country: ['Kuwait', 'Saudi Arabia', 'United Arab Emirates', 'Qatar', 'Egypt', 'Jordan'],
  ga4_device: ['mobile', 'desktop', 'tablet'],
  channel: ['Organic Search', 'Direct', 'Referral', 'Organic Social', 'Email', 'Paid Search', 'Display', 'Unassigned'], // prettier-ignore
}
/** The name in a list for row `n`, and a made-up one past its end. */
const pick = (list: keyof typeof lists, n = sql`n`) =>
  sql`coalesce((${sql.raw(`array['${lists[list].join("','")}']`)})[${n}], 'other ' || ${n})`

/**
 * Made-up rows for the last `days` days, and the coverage that says they were fetched just now. The
 * names repeat from day to day as real ones do: big ones every day, small ones now and then.
 */
export async function fillHistory(
  { db: { drizzle } }: Payload,
  property: Property,
  days: number,
  sizes: Record<string, number>,
) {
  const gsc = 'siteUrl' in property
  const to = dateIn(zoneOf(property))
  const from = addDays(to, 1 - days)
  const { id } = property
  const site = gsc ? `https://${property.siteUrl.replace(/^sc-domain:/, '')}` : ''
  // A number from 0 to 1 that is the same every time for the same row and day.
  const random = sql`(abs(hashtext(${id} || ' ' || d::date || ' ' || n)::bigint) % 1000 / 1000.0)`
  const spread = (size: number) =>
    sql`(case when n <= 10 then n else n + ${size}::int * (${random} * 3)::int end)`
  // One day's total, shared out: the first row gets the most. A breakdown adds up to less than the total.
  const share = (total: number, size: number) =>
    sql`(${total}::int / (n * (1 + ln(${size}::int))) * ${size === 1 ? sql`(1 + ${random} / 5)` : sql`(0.4 + ${random})`} + 1)::int`

  for (const [dataset, size] of Object.entries(sizes)) {
    const days_and_rows = sql`
      generate_series(${from}::date, ${to}::date, interval '1 day') d, generate_series(1, ${size}::int) n`
    if (gsc) {
      const has = (name: string) => dataset.split('_').includes(name)
      await drizzle.execute(sql`
        insert into gsc_rows (property_id, search_type, dataset, date, query, page, country, device,
          impressions, clicks, ctr, position)
        select rows.*, clicks::float8 / impressions, 1 + r * 30 from (
          select ${id}::int, 'web'::enum_gsc_rows_search_type, ${dataset}::enum_gsc_rows_dataset, d::date,
            ${has('query') ? sql`'example search ' || ${spread(size)}` : sql`''`},
            ${has('page') ? sql`${site} || '/page-' || ${has('query') ? sql`(n % 40 + 1)` : spread(size)}` : sql`''`},
            ${has('country') ? pick('country') : sql`''`}, ${has('device') ? pick('device') : sql`''`},
            i, (i * (${size === 1 ? 0.06 : 0.02} + ${random} * ${size === 1 ? 0.02 : 0.06}))::int
          from ${days_and_rows}, lateral (select ${share(10_000, size)} as i) x
        ) rows (a, b, c, e, f, g, h, j, impressions, clicks),
        lateral (select abs(hashtext(e || f || g)::bigint) % 1000 / 1000.0 as r) y`)
    } else {
      const names: Record<string, ReturnType<typeof sql>> = {
        total: sql`''`,
        channel: pick('channel'),
        source_medium: sql`'source-' || n || ' / referral'`,
        landing_page: sql`'/page-' || ${spread(size)}`,
        country: pick('ga4_country'),
        device: pick('ga4_device'),
      }
      await drizzle.execute(sql`
        insert into ga4_rows (property_id, dataset, date, value, sessions, active_users, new_users,
          engaged_sessions, screen_page_views, key_events, user_engagement_duration)
        select ${id}::int, ${dataset}::enum_ga4_rows_dataset, d::date, ${names[dataset]},
          s, (s * 0.8)::int, (s * 0.5)::int, (s * 0.6)::int, s * 3, (s * 0.02)::int, s * 45
        from ${days_and_rows}, lateral (select ${share(1_000, size)} as s) x`)
    }
    await drizzle.execute(sql`
      insert into coverage (source, property_ref, dataset, date, fetched_at, row_count)
      select ${gsc ? 'gsc' : 'ga4'}::enum_coverage_source, ${id}::int, ${gsc ? `web:${dataset}` : dataset}, d::date, now(), ${size}
      from generate_series(${from}::date, ${to}::date, interval '1 day') d`)
  }
  const table = sql.identifier(gsc ? 'gsc_properties' : 'ga4_properties')
  await drizzle.execute(sql`
    update ${table} set history_from = ${from}, history_to = ${to}, backfill_status = 'done',
      backfill_progress = 100, last_sync_at = now() where id = ${id}`)
  // Switching a property on queued a backfill, and there is no Google behind these.
  await drizzle.execute(sql`
    delete from sync_runs where source = ${gsc ? 'gsc' : 'ga4'} and property_ref = ${id}`)
}
