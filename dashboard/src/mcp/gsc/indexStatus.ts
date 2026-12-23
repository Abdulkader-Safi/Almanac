import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { z } from 'zod'

import { reasonOf } from '@/lib/planner/ensure'
import { inspect, type Inspection } from '@/lib/planner/inspections'
import { pagesOf } from '@/lib/sitemap'

import { offsetOf, page, paging } from '../result'
import { defineTool, ToolError } from '../tool'
import { belongs, outside, plain, problemsOf } from './inspectUrls'
import * as gsc from './shared'
import { knownSitemaps } from './sitemaps'

const AT_ONCE = 25 // Google takes about 7 seconds for each, and allows 600 a minute
const TIME_LIMIT = 45_000
/** No new inspection starts after this, so that the last ones can finish. */
const START_UNTIL = 35_000
const GIVE_UP = 5 // failures without a single success

/** The last inspection of every page of a property since a date. */
async function savedSince(payload: Payload, property: number, since: Date) {
  const { rows } = await payload.db.drizzle.execute(sql`
    select distinct on (url_key) url, result, fetched_at as "fetchedAt" from url_inspections
    where property_id = ${property} and fetched_at >= ${since.toISOString()}
    order by url_key, fetched_at desc`)
  return new Map(
    (rows as { url: string; result: Inspection['result']; fetchedAt: string }[]).map((row) => [
      row.url,
      { result: row.result, fetchedAt: new Date(row.fetchedAt), fromGoogle: false } as Inspection,
    ]),
  )
}

export const indexStatus = defineTool({
  name: 'gsc_index_status',
  title: 'Index status of a sitemap',
  description:
    "Which pages of a sitemap are in Google and why the others aren't: totals for each reason, and a row for each page, the ones with problems first. Google is slow, so one call inspects about 100 pages. While summary.remaining is above 0, call again with the same arguments and it goes on from there. After that, use the cursor for more rows. Google allows 2,000 inspections a day for a property. Pages missing from the sitemap are not in here: only Search Console's own Page indexing report lists those.",
  input: z.object({
    site_url: gsc.siteUrl,
    sitemap_url: gsc.webUrl
      .optional()
      .describe('One sitemap or sitemap index. Left out: every sitemap Search Console knows.'),
    max_age_days: z
      .number()
      .int()
      .min(1)
      .max(90)
      .default(7)
      .describe('Inspections up to this old count. Older ones are asked again.'),
    ...paging,
  }),
  run: async (args, context) => {
    const { payload, log, progress } = context
    const stop = Date.now() + START_UNTIL
    const property = await gsc.gscProperty(context, args.site_url)
    const need = gsc.needFor(context, property, TIME_LIMIT)
    const offset = offsetOf(args)

    let sitemaps = args.sitemap_url ? [args.sitemap_url] : []
    if (args.sitemap_url) {
      if (!belongs(property, args.sitemap_url)) throw new ToolError(outside)
    } else {
      const known = await knownSitemaps(context, property, need)
      sitemaps = (known.result.sitemap ?? []).flatMap(({ path }) => path ?? [])
      if (!sitemaps.length) {
        throw new ToolError('Search Console has no sitemap for this property. Give a sitemap_url.')
      }
    }
    const listed = await pagesOf(sitemaps, AbortSignal.any([need.signal, AbortSignal.timeout(15_000)])) // prettier-ignore
    const pages = listed.pages.filter((url) => belongs(property, url))
    const unread = listed.failed.map(({ sitemap, error }) => `${sitemap} (${error})`).join(', ')
    if (!pages.length) {
      throw new ToolError(
        unread
          ? `Almanac couldn't read the sitemap: ${unread}.`
          : 'The sitemap lists no pages of this property.',
      )
    }

    const since = new Date(Date.now() - args.max_age_days * 24 * 60 * 60_000)
    const saved = await savedSince(payload, property.id, since)
    const found = new Map<string, Inspection>()
    for (const url of pages) if (saved.has(url)) found.set(url, saved.get(url)!)

    // A cursor reads on in the same list, so nothing may change in it.
    const missing = args.cursor ? [] : pages.filter((url) => !found.has(url))
    const failed: { url: string; error: string }[] = []
    let problem: string | undefined
    let next = 0
    let done = 0
    let good = 0
    const worker = async () => {
      while (!problem && next < missing.length && Date.now() < stop) {
        const url = missing[next++]
        try {
          found.set(url, await inspect(payload, need, url))
          good++
        } catch (error) {
          const reason = reasonOf(error, need.signal)
          failed.push({ url, error: reason })
          const quota = (error as { quota?: boolean } | null)?.quota
          if (quota || need.signal.aborted || (!good && failed.length >= GIVE_UP)) problem = reason
        }
        await progress?.(++done, missing.length)
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))
    if (!found.size) throw new ToolError(problem ?? failed[0].error)

    const rows = [...found]
      .map(([url, inspection]) => {
        const one = plain(url, inspection)
        const { verdict, coverage, last_crawl, fetched_at } = one
        return { url, verdict, coverage, last_crawl, problems: problemsOf(one), fetched_at }
      })
      .sort(
        (a, b) =>
          Number(a.verdict === 'PASS') - Number(b.verdict === 'PASS') ||
          b.problems.length - a.problems.length ||
          (a.url < b.url ? -1 : 1),
      )
    const reasons = new Map<string, number>()
    for (const { coverage } of rows) {
      const reason = coverage ?? 'Google has no verdict'
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
    }
    const indexed = rows.filter((row) => row.verdict === 'PASS').length
    const remaining = pages.length - rows.length
    const summary = {
      listed: pages.length,
      inspected: rows.length,
      indexed,
      not_indexed: rows.length - indexed,
      remaining,
      reasons: [...reasons]
        .map(([reason, count]) => ({ reason, pages: count }))
        .sort((a, b) => b.pages - a.pages),
      failed: failed.slice(0, 20),
    }
    const notes = []
    if (problem) notes.push(`${problem} The other pages were not asked for.`)
    else if (remaining > failed.length) {
      notes.push(`${remaining} pages are left. Call again with the same arguments to go on.`)
    }
    const others = listed.pages.length - pages.length
    if (others) notes.push(`${others} pages in the sitemap belong to another site.`)
    if (unread) notes.push(`These sitemaps couldn't be read: ${unread}.`)
    if (listed.cut) notes.push('The sitemap is longer than Almanac reads, so some pages are left out.') // prettier-ignore
    const answer = page(
      args,
      { summary },
      rows.slice(offset),
      [...found.values()].map((one) => gsc.saved(one, need.signal)),
      notes,
    )
    log.source = answer.meta.source
    return answer
  },
})
