import type { Payload } from 'payload'

import { addDays, dateIn, datesFrom, daysBetween } from '@/lib/dates'
import { readWebsite } from '@/lib/umami/reports'
import type { UmamiProperty } from '@/payload-types'

import { periodIn, type Range } from '../../[source]/[id]/period'
import { MOST } from '../../[source]/[id]/words'

type Ranked = { name: string; visitors: number; visits: number; pageviews: number }
export type Moved = Ranked & { change: number; gone: boolean }
const none = { visitors: 0, visits: 0, pageviews: 0 }

/** Puts two rankings side by side, the most first. `by` is what they are ranked by. */
export function compare(
  now: Ranked[],
  before: Ranked[],
  by: 'pageviews' | 'visitors',
  most = MOST,
): Moved[] {
  const then = new Map(before.map((row) => [row.name, row[by]]))
  const here = new Set(now.map(({ name }) => name))
  // A list that came back full was cut off, so a name missing from it may still have numbers.
  const [knowsNow, knowsThen] = [now.length < most, before.length < most]
  return [
    ...now.map((row) => {
      const old = then.get(row.name) ?? (knowsThen ? 0 : row[by])
      return { ...row, change: row[by] - old, gone: false }
    }),
    ...(knowsNow ? before : [])
      .filter(({ name }) => !here.has(name))
      .map((row) => ({ name: row.name, ...none, change: -row[by], gone: true })),
  ].sort((a, b) => b[by] - a[by])
}

/** The numbers of a website for its page, straight from Umami. Throws an `UmamiError`. */
export async function loadWebsite(
  payload: Payload,
  website: Pick<UmamiProperty, 'websiteId' | 'connection'>,
  days: string | undefined,
  now = new Date(),
) {
  const site = await readWebsite(payload, website)
  const today = dateIn(site.timezone, now)
  const [firstDay, soFar, online] = await Promise.all([
    site.firstDay(),
    site.totals({ from: today, to: today }),
    site.online(),
  ])
  const live = { online, today: soFar }
  if (!firstDay || firstDay >= today) return { ...live, period: null }

  // Every day until yesterday is complete: Umami counts at once.
  const saved = new Set(datesFrom(firstDay, addDays(today, -1)))
  const { points, ...period } = periodIn(saved, site.timezone, days, now, 1)
  const { range, before, compared, step } = period
  const both = async <T>(read: (within: Range) => Promise<T[]>) =>
    Promise.all([read(range), compared ? read(before) : []])
  const ranking = async (type: string, by: 'pageviews' | 'visitors') =>
    compare(...(await both((within) => site.ranking(within, type, { limit: MOST }))), by)
  const shares = (type: string) => site.counts(range, type, { limit: 8 })

  const [figures, earlier, spots, pages, sources, events, ...rest] = await Promise.all([
    site.totals(range),
    compared ? site.totals(before) : null,
    points(async (within) => {
      const found = new Map<number, Pick<Ranked, 'visitors' | 'pageviews'>>()
      for (const { at, visitors, pageviews } of await site.series(within, 'day')) {
        const back = Math.floor(daysBetween(at.slice(0, 10), within.to) / step)
        const sum = found.get(back) ?? none
        found.set(back, {
          visitors: sum.visitors + visitors,
          pageviews: sum.pageviews + pageviews,
        })
      }
      return found
    }, none),
    ranking('path', 'pageviews'),
    ranking('referrer', 'visitors'),
    both((within) => site.counts(within, 'event', { limit: MOST })),
    shares('channel'),
    shares('device'),
    shares('browser'),
    shares('os'),
    shares('country'),
  ])
  const [channels, devices, browsers, systems, countries] = rest
  // An event has one number, so it borrows the place of the views.
  const asViews = (list: { name: string; count: number }[]) =>
    list.map(({ name, count }) => ({ ...none, name, pageviews: count }))
  return {
    ...live,
    period: {
      ...period,
      figures,
      earlier,
      points: spots,
      pages,
      sources,
      events: compare(asViews(events[0]), asViews(events[1]), 'pageviews'),
      channels,
      devices,
      browsers,
      systems,
      countries,
    },
  }
}
export type WebsiteData = Awaited<ReturnType<typeof loadWebsite>>
