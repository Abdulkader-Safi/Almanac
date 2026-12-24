import type { Payload } from 'payload'

import { zone } from '@/jobs/nightly'
import type { UmamiProperty } from '@/payload-types'

import { addDays, dateIn, midnight } from '../dates'
import { askUmami, type Params } from './client'

/** Umami's own names. `totaltime` is in seconds. */
const names = ['visitors', 'visits', 'pageviews', 'bounces', 'totaltime'] as const
export type Numbers = Record<(typeof names)[number], number>
type Raw = Partial<Record<(typeof names)[number], number | string | null>>

export const numbersOf = (raw: Raw) =>
  Object.fromEntries(names.map((name) => [name, Number(raw[name] ?? 0)])) as Numbers
export const nothing = numbersOf({})
export const add = (a: Numbers, b: Numbers) =>
  Object.fromEntries(names.map((name) => [name, a[name] + b[name]])) as Numbers

/** Visits with one page, as a share from 0 to 1. */
export const bounceRate = ({ bounces, visits }: Numbers) =>
  visits ? Math.min(bounces, visits) / visits : 0
/** Seconds, on average. */
export const visitTime = ({ totaltime, visits }: Numbers) => (visits ? totaltime / visits : 0)

export type Unit = 'hour' | 'day' | 'month'

/**
 * Reads one website, always from Umami itself: it keeps every day and has no quota, so a copy here
 * would only be older. Dates are days in the time zone of the sync, because Umami has none of its own.
 */
export async function readWebsite(
  payload: Payload,
  { websiteId, connection }: Pick<UmamiProperty, 'websiteId' | 'connection'>,
) {
  const id = typeof connection === 'object' ? connection.id : connection
  const server = await payload.findByID({ collection: 'umami-connections', id, depth: 0 })
  const site = encodeURIComponent(websiteId)
  const ask = <T>(path: string, params?: Params) =>
    askUmami<T>(server, `websites/${site}/${path}`, params)
  const timezone = zone()
  const within = ({ from, to }: { from: string; to: string }) => ({
    startAt: midnight(from, timezone),
    endAt: midnight(addDays(to, 1), timezone) - 1,
    timezone,
  })
  type Range = Parameters<typeof within>[0]
  return {
    timezone,
    /** The day of the first visit. Null for a website nobody has visited. */
    firstDay: async () => {
      const { startDate } = await ask<{ startDate?: string | null }>('daterange')
      return startDate ? dateIn(timezone, new Date(startDate)) : null
    },
    /** For the whole range, so someone who came on two days is one visitor. */
    totals: async (range: Range, filters?: Params) =>
      numbersOf(await ask<Raw>('stats', { ...filters, ...within(range) })),
    /** `at` is "2026-12-24 15:00" on the clock of the time zone. Times without visits are left out. */
    series: async (range: Range, unit: Unit, filters?: Params) => {
      const params = { ...filters, ...within(range), unit }
      const { series } = await ask<{ series: (Raw & { x: string })[] }>('stats/series', params)
      return series.map(({ x, ...raw }) => ({
        at: x.slice(0, 16).replace('T', ' '),
        numbers: numbersOf(raw),
      }))
    },
    /** The names of one kind, such as pages, with the numbers of each. */
    ranking: async (
      range: Range,
      type: string,
      { limit, offset, ...filters }: Params & { limit: number },
    ) => {
      const params = { ...filters, ...within(range), type, limit, offset }
      const rows = await ask<(Raw & { name: string | null })[]>('metrics/expanded', params)
      return rows.map(({ name, ...raw }) => ({ name: name ?? '', numbers: numbersOf(raw) }))
    },
    /** One number by name: how often an event happened, or how many visitors a country had. */
    counts: async (
      range: Range,
      type: string,
      { limit, offset, ...filters }: Params & { limit: number },
    ) => {
      const params = { ...filters, ...within(range), type, limit, offset }
      const rows = await ask<{ x: string | null; y: number | string }[]>('metrics', params)
      return rows.map(({ x, y }) => ({ name: x ?? '', count: Number(y) }))
    },
    /** People on the site in the last 5 minutes. */
    online: async () => Number((await ask<{ visitors?: number }>('active')).visitors ?? 0),
    /** The last 30 minutes. */
    realtime: () =>
      askUmami<{
        totals?: Partial<Record<'views' | 'visitors' | 'events' | 'countries', number>>
        urls?: Record<string, number>
        referrers?: Record<string, number>
        countries?: Record<string, number>
      }>(server, `realtime/${site}`, { timezone }),
  }
}
