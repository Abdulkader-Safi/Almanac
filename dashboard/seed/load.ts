import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload } from 'payload'

import { auditFilters, auditPage } from '../src/lib/auditLog'
import type { Property } from '../src/lib/sync/runs'
import { ask, closeAll, connect, signIn } from '../tests/mcpClient'
import { fillHistory } from './rows'

// Fills a database whose name ends in "_load" with 50 properties, 50 users and 5 years, then times
// what history answers. The steps are in the README. It needs about 10 GB.
if (!process.env.DATABASE_URL?.endsWith('_load')) throw new Error('Not a load database')
const days = 5 * 365 + 1
const big = { total: 1, query: 500, page: 150, country: 60, device: 3, query_page: 800 }
const normal = { total: 1, query: 160, page: 50, country: 25, device: 3, query_page: 260 }
const ga4 = { total: 1, channel: 8, source_medium: 25, landing_page: 60, country: 30, device: 3 }

const payload = await getPayload({ config })
const { drizzle } = payload.db
const started = performance.now()
const seconds = () => `${((performance.now() - started) / 1000).toFixed(0)} s`

if (!(await payload.count({ collection: 'gsc-properties' })).totalDocs) {
  const on = { enabled: true, backfillStatus: 'none' } as const
  const jobs: (() => Promise<void>)[] = []
  for (let i = 1; i <= 25; i++) {
    const site = await payload.create({
      collection: 'gsc-properties',
      data: { ...on, siteUrl: `sc-domain:site-${i}.example`, propertyType: 'domain' },
    })
    const app = await payload.create({
      collection: 'ga4-properties',
      data: {
        ...on,
        propertyId: `properties/${i}`,
        displayName: `Site ${i}`,
        timeZone: 'Asia/Kuwait',
      },
    })
    jobs.push(() => fillHistory(payload, site as Property, days, i === 1 ? big : normal))
    jobs.push(() => fillHistory(payload, app as Property, days, ga4))
  }
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let job; (job = jobs.shift());) await job()
    }),
  )
  const user = await signIn(payload, 'load')
  for (let i = 1; i < 50; i++) {
    await payload.create({
      collection: 'users',
      data: {
        name: `User ${i}`,
        email: `user-${i}@example.com`,
        password: 'made up',
        role: 'user',
      },
      user: { ...user, collection: 'users' },
    })
  }
  // 20 questions a day from each user.
  await drizzle.execute(sql`
    insert into audit_log (at, kind, user_id, user_email, client_name, tool, properties, args, source,
      google_calls, result_chars, duration_ms, outcome)
    select now() - n * interval '88 seconds', 'mcp_call', u.id, u.email, 'Claude', 'gsc_search_analytics',
      jsonb_build_array('sc-domain:site-' || n % 25 + 1 || '.example'), '{}', 'history', 0, 5000, 100,
      (case when n % 100 = 0 then 'error' else 'ok' end)::enum_audit_log_outcome
    from generate_series(1, 1800000) n
    join (select id, email, row_number() over (order by id) as r from users) u on u.r = n % 50 + 1`)
  await drizzle.execute(sql`vacuum analyze`)
  console.log(`Filled in ${seconds()}`)
}
const { rows: sizes } = await drizzle.execute(sql`
  select (select count(*) from gsc_rows)::int as gsc, (select count(*) from ga4_rows)::int as ga4,
    (select count(*) from audit_log)::int as audit,
    pg_size_pretty(pg_database_size(current_database())) as size`)
console.log(sizes[0])

const app = await connect('load')
const times: { question: string; range: string; ms: number }[] = []
const ranges: [string, string][] = [
  ['28 days', '28daysAgo'],
  ['16 months', '487daysAgo'],
  ['5 years', '1820daysAgo'],
]
for (const site of [1, 2, 13, 25]) {
  const site_url = `sc-domain:site-${site}.example`
  for (const [range, start_date] of ranges) {
    const dates = { start_date, end_date: 'yesterday' }
    const half = `${Math.floor(parseInt(start_date) / 2)}daysAgo`
    const page = `https://site-${site}.example/page-5`
    const by = (...dimensions: string[]) => ({ site_url, ...dates, dimensions })
    const questions: [string, string, object][] = [
      ['total by date', 'gsc_search_analytics', by('date')],
      ['queries', 'gsc_search_analytics', by('query')],
      ['pages', 'gsc_search_analytics', by('page')],
      ['queries with pages', 'gsc_search_analytics', by('query', 'page')],
      ['queries by date', 'gsc_search_analytics', by('date', 'query')],
      ['queries of a page', 'gsc_page_queries', { site_url, ...dates, page }],
      ['compare queries', 'gsc_compare_periods', {
        site_url,
        dimension: 'query',
        period_a: { start_date: half, end_date: 'yesterday' },
        period_b: { start_date, end_date: half },
      }], // prettier-ignore
      ['traffic drop', 'gsc_traffic_drop', { site_url, start_date: half, end_date: 'yesterday' }],
      ['GA4 pages by views', 'ga4_run_report', {
        property_id: `properties/${site}`,
        ...dates,
        dimensions: ['landingPage'],
        metrics: ['screenPageViews'],
      }], // prettier-ignore
      ['GA4 sessions by date', 'ga4_run_report', {
        property_id: `properties/${site}`,
        ...dates,
        dimensions: ['date'],
        metrics: ['sessions'],
      }], // prettier-ignore
    ]
    for (const [question, tool, args] of questions) {
      const from = performance.now()
      const { isError, text } = await ask(app, tool, args)
      const ms = Math.round(performance.now() - from)
      if (isError) throw new Error(`${question}: ${text}`)
      if (JSON.parse(text).meta.source !== 'history') throw new Error(`${question} asked Google`)
      times.push({ question, range, ms })
    }
  }
}
for (const [question, query] of [
  ['audit log, all time', 'days=all'],
  ['audit log, one property', 'days=all&property=sc-domain:site-3.example'],
  ['audit log, errors', 'days=all&errors=1'],
]) {
  const from = performance.now()
  await auditPage(payload, auditFilters(new URLSearchParams(query)), 1, 15)
  times.push({ question, range: '5 years', ms: Math.round(performance.now() - from) })
}
// The slowest of the properties, for each question.
const table: Record<string, Record<string, number>> = {}
for (const { question, range, ms } of times) {
  table[question] ??= {}
  table[question][range] = Math.max(table[question][range] ?? 0, ms)
}
console.table(table)
console.log(`Done in ${seconds()}`)
await closeAll()
await payload.destroy()
process.exit(0)
