import { z } from 'zod'

import { reasonOf } from '@/lib/planner/ensure'
import { inspect, type Inspection } from '@/lib/planner/inspections'
import type { GscProperty } from '@/payload-types'

import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as gsc from './shared'

const AT_ONCE = 5
/** Google takes a few seconds for each URL, so twenty need longer than other questions. */
const BATCH_TIME_LIMIT = 45_000

/** Google counts a refused URL against the 2,000 a day too, so catch the obvious ones here. */
export function belongs({ siteUrl, propertyType }: GscProperty, url: string) {
  if (propertyType === 'url_prefix') return url.startsWith(siteUrl)
  if (propertyType !== 'domain') return true
  const domain = siteUrl.replace('sc-domain:', '')
  const { hostname } = new URL(url)
  return hostname === domain || hostname.endsWith(`.${domain}`)
}
export const outside = "This URL isn't part of the property."

export function plain(url: string, { result: found, fetchedAt }: Inspection) {
  const index = found.indexStatusResult ?? {}
  const rich = found.richResultsResult
  const mobile = found.mobileUsabilityResult?.verdict
  return {
    url,
    verdict: index.verdict ?? null,
    coverage: index.coverageState ?? null,
    last_crawl: index.lastCrawlTime ?? null,
    crawled_as: index.crawledAs ?? null,
    page_fetch: index.pageFetchState ?? null,
    robots_txt: index.robotsTxtState ?? null,
    indexing: index.indexingState ?? null,
    google_canonical: index.googleCanonical ?? null,
    user_canonical: index.userCanonical ?? null,
    sitemaps: index.sitemap ?? [],
    linked_from: (index.referringUrls ?? []).slice(0, 5),
    mobile_usability: mobile && mobile !== 'VERDICT_UNSPECIFIED' ? mobile : null,
    rich_results: rich
      ? {
          verdict: rich.verdict ?? null,
          items: (rich.detectedItems ?? []).map(({ richResultType, items }) => ({
            type: richResultType,
            count: items?.length ?? 0,
            issues: [
              ...new Set(
                (items ?? []).flatMap((item) =>
                  (item.issues ?? []).map((issue) => `${issue.severity}: ${issue.issueMessage}`),
                ),
              ),
            ],
          })),
        }
      : null,
    fetched_at: fetchedAt.toISOString(),
  }
}
type Page = ReturnType<typeof plain>

/** What is wrong with a page, in words. Empty when Google has it as it should. */
export function problemsOf(page: Page) {
  const found: string[] = []
  if (page.verdict !== 'PASS') found.push(page.coverage ?? 'Google has no verdict')
  if (page.robots_txt === 'DISALLOWED') found.push('Blocked by robots.txt')
  if (page.indexing?.startsWith('BLOCKED')) found.push('Blocked by noindex')
  const fetched = [null, 'SUCCESSFUL', 'PAGE_FETCH_STATE_UNSPECIFIED'].includes(page.page_fetch)
  if (!fetched) found.push(`Google couldn't fetch it: ${page.page_fetch}`)
  const { google_canonical: google, user_canonical: own } = page
  if (google && own && google !== own) found.push('Google chose another canonical')
  if (page.rich_results?.verdict === 'FAIL') found.push('Rich results have errors')
  return found
}

const verdicts =
  'verdict PASS means the page is in Google, NEUTRAL that it is left out, FAIL that something is wrong. coverage says why.'

export const inspectUrl = defineTool({
  name: 'gsc_inspect_url',
  title: 'Inspect a URL',
  description: `What Google knows about one page: whether it is indexed, the last crawl, the canonical, and rich results. ${verdicts} mobile_usability is usually empty, because Google stopped that report. Saved for 24 hours.`,
  input: z.object({
    site_url: gsc.siteUrl,
    url: gsc.webUrl.describe('The full address of the page.'),
  }),
  run: async (args, context) => {
    const property = await gsc.gscProperty(context, args.site_url)
    if (!belongs(property, args.url)) throw new ToolError(outside)
    const need = gsc.needFor(context, property)
    const found = await inspect(context.payload, need, args.url).catch((error) => {
      throw new ToolError(reasonOf(error, need.signal))
    })
    const origin = gsc.saved(found, need.signal)
    context.log.source = origin.source
    const page = plain(args.url, found)
    return result({ inspection: page, problems: problemsOf(page) }, [origin])
  },
})

export const inspectUrls = defineTool({
  name: 'gsc_inspect_urls',
  title: 'Inspect several URLs',
  description: `What Google knows about up to 20 pages, with a summary of the problems. ${verdicts} Each page is saved for 24 hours. Google allows 2,000 inspections a day for a property.`,
  input: z.object({ site_url: gsc.siteUrl, urls: z.array(gsc.webUrl).min(1).max(20) }),
  run: async (args, context) => {
    const { payload, log, progress } = context
    const property = await gsc.gscProperty(context, args.site_url)
    const need = gsc.needFor(context, property, BATCH_TIME_LIMIT)
    const urls = [...new Set(args.urls)]
    const answers: (Page | { url: string; error: string })[] = []
    const origins: ReturnType<typeof gsc.saved>[] = []
    let done = 0
    const queue = urls.entries()
    const worker = async () => {
      for (const [i, url] of queue) {
        try {
          if (!belongs(property, url)) throw new ToolError(outside)
          const found = await inspect(payload, need, url)
          answers[i] = plain(url, found)
          origins.push(gsc.saved(found, need.signal))
        } catch (error) {
          answers[i] = { url, error: reasonOf(error, need.signal) }
        }
        await progress?.(++done, urls.length)
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker))

    const pages = answers.filter((one): one is Page => !('error' in one))
    if (!pages.length) throw new ToolError((answers[0] as { error: string }).error)
    const problems = new Map<string, string[]>()
    for (const page of pages) {
      for (const problem of problemsOf(page)) {
        problems.set(problem, [...(problems.get(problem) ?? []), page.url])
      }
    }
    const summary = {
      inspected: pages.length,
      indexed: pages.filter((page) => page.verdict === 'PASS').length,
      failed: answers.length - pages.length,
      problems: [...problems].map(([problem, where]) => ({ problem, urls: where })),
    }
    const answer = result({ summary, inspections: answers }, origins)
    log.source = answer.meta.source
    return answer
  },
})
