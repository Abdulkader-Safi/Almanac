import type { Payload } from 'payload'
import { z } from 'zod'

import { searchTypes } from '@/collections/history'
import { addDays, dateIn, GSC_TIME_ZONE, resolveDate } from '@/lib/dates'
import type { Scope } from '@/lib/oauth/resolveScope'
import { reasonOf, type Origin } from '@/lib/planner/ensure'
import type { Need, SearchType } from '@/lib/planner/gsc'
import type { GscProperty } from '@/payload-types'

import { ToolError, type Log } from '../tool'

/** Google answers within this, or the tool answers from what is saved. Leaves a second to do it in. */
export const TIME_LIMIT = 14_000

export const siteUrl = z
  .string()
  .max(2_048)
  .describe('The property, exactly as list_my_properties gives it.')
export const searchType = z
  .enum(searchTypes)
  .default('web')
  .describe('Which Google search: web, image, video, news (the News tab), discover or googleNews.')
const date = (what: string) =>
  z.string().max(20).describe(`${what} YYYY-MM-DD, today, yesterday or NdaysAgo, in Pacific Time.`)
export const range = {
  start_date: date('First date.').default('28daysAgo'),
  end_date: date('Last date, included.').default('yesterday'),
}
export const period = z.object({
  start_date: date('First date.'),
  end_date: date('Last date, included.'),
})
export const webUrl = z.url({ protocol: /^https?$/ }).max(2_048)
export const dimensionValue = z.string().min(1).max(4_096)

export type Context = { payload: Payload; scope: Scope; log: Log }

/**
 * The property someone asks about, if they may. One that doesn't exist gets the same words as one that
 * isn't theirs, so nobody can find out what else is here.
 */
export async function gscProperty({ payload, scope, log }: Context, site_url: string) {
  const { docs } = await payload.find({
    collection: 'gsc-properties',
    where: { siteUrl: { equals: site_url }, id: { in: scope.gscIds } },
    depth: 0,
    limit: 1,
  })
  const property: GscProperty | undefined = docs[0]
  if (!property) throw new ToolError("This property isn't available to you", 'denied')
  log.properties = [property.siteUrl]
  return property
}

export function resolveRange(
  { start_date, end_date }: { start_date: string; end_date: string },
  timeZone = GSC_TIME_ZONE,
) {
  const [from, to] = Object.entries({ start_date, end_date }).map(([name, text]) => {
    const found = resolveDate(text, timeZone)
    if (found) return found
    throw new ToolError(
      `${name} "${text}" isn't a date. Use YYYY-MM-DD, today, yesterday or NdaysAgo.`,
    )
  })
  if (from > to) throw new ToolError(`start_date (${from}) is after end_date (${to}).`)
  if (from > dateIn(timeZone)) throw new ToolError(`${from} is in the future.`)
  return { from, to }
}

/** What a request to Google needs, for a question without dates. */
export const needFor = ({ log }: Context, property: GscProperty, timeLimit = TIME_LIMIT) => ({
  property: property.id,
  siteUrl: property.siteUrl,
  signal: AbortSignal.timeout(timeLimit),
  onCall: () => {
    log.googleCalls++
  },
})

/** The origin of one saved answer. An old copy, kept because Google failed, says so. */
export const saved = (
  one: { fetchedAt: Date; fromGoogle?: boolean; problem?: unknown; dataThrough?: string | null },
  signal?: AbortSignal,
  source?: 'gsc' | 'ga4',
): Origin => ({
  source: one.fromGoogle ? 'google' : 'history',
  googleCalls: 0,
  fetchedAt: one.fetchedAt,
  dataThrough: one.dataThrough ?? null,
  truncated: false,
  notes: one.problem
    ? [`${reasonOf(one.problem, signal, source)} This is an older saved copy.`]
    : [],
})

/** What the planner needs to know, apart from the dataset. */
export const needOf = (
  context: Context,
  property: GscProperty,
  type: SearchType,
  dates: { from: string; to: string },
): Omit<Need, 'dataset'> => ({
  ...needFor(context, property),
  searchType: type,
  ...dates,
})

/** Google needs 2 to 3 days to finish counting, which makes a new period look worse than it is. */
export const unfinished = (to: string) =>
  to > addDays(dateIn(GSC_TIME_ZONE), -3)
    ? ['Google is still counting the last 2 to 3 days, so they look lower than they will be.']
    : []
