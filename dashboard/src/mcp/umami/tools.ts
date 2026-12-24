import { z } from 'zod'

import { addDays, daysBetween } from '@/lib/dates'
import type { Origin } from '@/lib/planner/ensure'
import { propertyKey } from '@/lib/propertyKey'
import { bounceRate, readWebsite, visitTime, type Numbers } from '@/lib/umami/reports'

import { resolveRange, type Context } from '../gsc/shared'
import { offsetOf, page, paging, result } from '../result'
import { defineTool, ToolError } from '../tool'

const website_id = z
  .string()
  .regex(/^[\w-]{1,64}$/, "isn't a website_id from list_my_properties")
  .describe('The website, exactly as list_my_properties gives it.')

const date = (what: string) =>
  z
    .string()
    .max(20)
    .describe(`${what} YYYY-MM-DD, today, yesterday or NdaysAgo, in the time_zone of the answer.`)
const range = {
  start_date: date('First date.').default('28daysAgo'),
  end_date: date('Last date, included.').default('yesterday'),
}

const filterNames = [
  'path',
  'title',
  'query',
  'referrer',
  'hostname',
  'event',
  'tag',
  'country',
  'region',
  'city',
  'language',
  'device',
  'browser',
  'os',
  'utmSource',
  'utmMedium',
  'utmCampaign',
  'utmContent',
  'utmTerm',
] as const
const filters = z
  .partialRecord(z.enum(filterNames), z.string().min(1).max(500))
  .default({})
  .describe(
    'Count only visits that match all of these, such as {"country": "KW", "path": "/pricing"}. Write values as umami_breakdown gives them.',
  )

/** The website someone asks about, if they may. An unknown one gets the same words as someone else's. */
async function open({ payload, scope, log }: Context, id: string) {
  const { docs } = await payload.find({
    collection: 'umami-properties',
    where: { websiteId: { equals: id }, id: { in: scope.umamiIds } },
    sort: 'id',
    depth: 0,
    limit: 1,
  })
  const website = docs[0]
  if (!website) throw new ToolError("This property isn't available to you", 'denied')
  log.properties = [propertyKey(website)]
  log.source = 'umami'
  const site = await readWebsite(payload, website)
  const about = { name: website.name, domain: website.domain ?? null, time_zone: site.timezone }
  return { site, about }
}

/** Umami's own problems reach the user in plain words. */
const words = async <T>(answer: Promise<T>) =>
  answer.catch((error) => {
    throw error instanceof Error && error.name === 'UmamiError'
      ? new ToolError(error.message)
      : error
  })

const origin = (): Origin[] => [
  {
    source: 'umami',
    googleCalls: 0,
    fetchedAt: new Date(),
    dataThrough: null,
    truncated: false,
    notes: [],
  },
]

const shown = (numbers: Numbers) => ({
  visitors: numbers.visitors,
  visits: numbers.visits,
  views: numbers.pageviews,
  bounce_rate: Math.round(bounceRate(numbers) * 10_000) / 10_000,
  avg_visit_seconds: Math.round(visitTime(numbers)),
})
const meaning =
  'visitors are unique people over the whole range, bounce_rate is the share of visits with one page (0 to 1).'

export const umamiOverview = defineTool({
  name: 'umami_overview',
  title: 'Umami totals',
  description: `Visitors, visits, page views, bounce rate and average visit time of a website in Umami, next to the same number of days before. Here ${meaning}`,
  input: z.object({ website_id, ...range, filters }),
  run: async (args, context) => {
    const { site, about } = await open(context, args.website_id)
    const now = resolveRange(args, site.timezone)
    const days = daysBetween(now.from, now.to) + 1
    const before = { from: addDays(now.from, -days), to: addDays(now.from, -1) }
    const [current, previous, firstDay] = await words(
      Promise.all([
        site.totals(now, args.filters),
        site.totals(before, args.filters),
        site.firstDay(),
      ]),
    )
    const notes =
      firstDay && firstDay > before.from
        ? [`This website has numbers in Umami since ${firstDay}.`]
        : []
    return result(
      {
        ...about,
        period: { ...now, ...shown(current) },
        before: { ...before, ...shown(previous) },
      },
      origin(),
      notes,
    )
  },
})

export const umamiTraffic = defineTool({
  name: 'umami_traffic',
  title: 'Umami over time',
  description:
    'Visitors and page views of a website in Umami, per hour, day or month. Times without a visit have no row. Never add up visitors over rows: someone who comes back counts in each. Use umami_overview for a total.',
  input: z.object({
    website_id,
    ...range,
    unit: z.enum(['hour', 'day', 'month']).default('day'),
    filters,
    ...paging,
  }),
  run: async (args, context) => {
    const offset = offsetOf(args)
    const { site, about } = await open(context, args.website_id)
    const dates = resolveRange(args, site.timezone)
    const days = daysBetween(dates.from, dates.to) + 1
    if (args.unit === 'hour' && days > 31) {
      throw new ToolError('Ask for at most 31 days per hour, or use the unit day.')
    }
    if (args.unit === 'day' && days > 1_100) {
      throw new ToolError('Ask for at most 3 years per day, or use the unit month.')
    }
    const rows = await words(site.series(dates, args.unit, args.filters))
    const length = { hour: 16, day: 10, month: 7 }[args.unit]
    return page(
      args,
      { ...about, ...dates },
      rows.slice(offset).map(({ at, visitors, pageviews }) => ({
        [args.unit]: at.slice(0, length),
        visitors,
        views: pageviews,
      })),
      origin(),
    )
  },
})

export const umamiBreakdown = defineTool({
  name: 'umami_breakdown',
  title: 'Umami by page, source, country and more',
  description: `Ranks what is in Umami for a website: pages (path), first and last pages (entry, exit), sources (referrer, channel, utm...), places, devices, or custom events (event, which gives a count of how often each happened), by visitors. Visits without a value are left out: for direct visits, ask for the channel.`,
  input: z.object({
    website_id,
    dimension: z.enum([...filterNames, 'entry', 'exit', 'channel', 'screen']),
    ...range,
    filters,
    ...paging,
  }),
  run: async (args, context) => {
    const offset = offsetOf(args)
    const { site, about } = await open(context, args.website_id)
    const dates = resolveRange(args, site.timezone)
    // One more than asked for, to know whether there is a next page.
    const asked = { ...args.filters, limit: args.row_limit + 1, offset }
    const rows = await words<object[]>(
      args.dimension === 'event'
        ? site.counts(dates, 'event', asked)
        : site
            .ranking(dates, args.dimension, asked)
            .then((found) => found.map(({ pageviews, ...row }) => ({ ...row, views: pageviews }))),
    )
    return page(args, { ...about, ...dates, dimension: args.dimension }, rows, origin())
  },
})

const top = (counts: Record<string, number> = {}) =>
  Object.entries(counts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 50)
    .map(([name, count]) => ({ name, count }))

export const umamiRealtime = defineTool({
  name: 'umami_realtime',
  title: 'Umami right now',
  description:
    'Who is on a website in Umami now: visitors in the last 5 minutes, and the totals, pages, referrers and countries of the last 30 minutes. On a busy website the lists cover its newest 100 views and events, and visitors and events are null.',
  input: z.object({ website_id }),
  run: async (args, context) => {
    const { site, about } = await open(context, args.website_id)
    const [online, { visitors, views, events, urls, referrers, countries }] = await words(
      Promise.all([site.online(), site.realtime()]),
    )
    return result(
      {
        ...about,
        online_now: online,
        last_30_minutes: {
          visitors,
          views,
          events,
          pages: top(urls),
          referrers: top(referrers),
          countries: top(countries),
        },
      },
      origin(),
    )
  },
})
