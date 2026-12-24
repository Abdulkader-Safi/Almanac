import type { Payload } from 'payload'

import { addDays, dateIn, datesFrom, daysBetween } from '@/lib/dates'
import { add, nothing, readWebsite, type Numbers } from '@/lib/umami/reports'
import type { UmamiProperty } from '@/payload-types'

import { periodIn, type Range } from '../../[source]/[id]/period'
import { MOST } from '../../[source]/[id]/words'

export type Moved = { name: string; now: Numbers; change: number; gone: boolean }

/** Puts two rankings side by side, the most first. `by` is what they are ranked by. */
export function compare(
  now: { name: string; numbers: Numbers }[],
  before: { name: string; numbers: Numbers }[],
  by: 'pageviews' | 'visitors',
  most = MOST,
): Moved[] {
  const then = new Map(before.map(({ name, numbers }) => [name, numbers[by]]))
  const here = new Set(now.map(({ name }) => name))
  // A list that came back full was cut off, so a name missing from it may still have numbers.
  const [knowsNow, knowsThen] = [now.length < most, before.length < most]
  return [
    ...now.map(({ name, numbers }) => {
      const old = then.get(name) ?? (knowsThen ? 0 : numbers[by])
      return { name, now: numbers, change: numbers[by] - old, gone: false }
    }),
    ...(knowsNow ? before : [])
      .filter(({ name }) => !here.has(name))
      .map(({ name, numbers }) => ({ name, now: nothing, change: -numbers[by], gone: true })),
  ].sort((a, b) => b.now[by] - a.now[by])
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
      const found = new Map<number, Numbers>()
      for (const { at, numbers } of await site.series(within, 'day')) {
        const back = Math.floor(daysBetween(at.slice(0, 10), within.to) / step)
        found.set(back, add(found.get(back) ?? nothing, numbers))
      }
      return found
    }, nothing),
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
    list.map(({ name, count }) => ({ name, numbers: { ...nothing, pageviews: count } }))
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
