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

/** Visits with one page, as a share from 0 to 1. */
export const bounceRate = ({ bounces, visits }: Numbers) =>
  visits ? Math.min(bounces, visits) / visits : 0
/** Seconds, on average. */
export const visitTime = ({ totaltime, visits }: Numbers) => (visits ? totaltime / visits : 0)

export type Unit = 'hour' | 'day' | 'month'
type Page = Params & { limit: number; offset?: number }

/**
 * Umami reads "t.co" as its operator "t" and splits at commas, so every value says what it means.
 * It ranks languages as "en" where a visit has "en-US".
 */
const only = (filters: Params) =>
  Object.fromEntries(
    Object.entries(filters).map(([name, value]) => [
      name,
      `${name === 'language' || String(value).includes(',') ? 'c' : 'eq'}.${value}`,
    ]),
  )
/** Umami always sends every channel. */
const cut = <T>(type: string, rows: T[], limit: number, offset: number) =>
  type === 'channel' ? rows.slice(offset, offset + limit) : rows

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
    totals: async (range: Range, filters: Params = {}) =>
      numbersOf(await ask<Raw>('stats', { ...only(filters), ...within(range) })),
    /**
     * `at` is "2026-12-24 15:00" on the clock of the time zone. Times without visits are left out.
     * Umami has only these two figures over time.
     */
    series: async (range: Range, unit: Unit, filters: Params = {}) => {
      // Asked for more than seven months in days, Umami answers in months.
      const parts: Range[] = []
      for (let from = range.from; from <= range.to; from = addDays(parts.at(-1)!.to, 1)) {
        const to = unit === 'month' ? range.to : addDays(from, 179)
        parts.push({ from, to: to < range.to ? to : range.to })
      }
      type Spots = { x: string; y: number | string }[]
      const answers = await Promise.all(
        parts.map((part) =>
          ask<{ pageviews: Spots; sessions: Spots }>('pageviews', {
            ...only(filters),
            ...within(part),
            unit,
          }),
        ),
      )
      const found = new Map<string, { visitors: number; pageviews: number }>()
      for (const { pageviews, sessions } of answers) {
        for (const [name, spots] of [
          ['pageviews', pageviews],
          ['visitors', sessions],
        ] as const) {
          for (const { x, y } of spots) {
            const at = x.slice(0, 16).replace('T', ' ')
            found.set(at, { visitors: 0, pageviews: 0, ...found.get(at), [name]: Number(y) })
          }
        }
      }
      return [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([at, spot]) => ({ at, ...spot }))
    },
    /**
     * The names of one kind, such as pages, most visitors first. Umami sends bounces and time too,
     * but on Postgres they are always 0 for pages and sources, so they stay out.
     */
    ranking: async (range: Range, type: string, { limit, offset = 0, ...filters }: Page) => {
      const params = { ...only(filters), ...within(range), type, limit, offset }
      const rows = await ask<(Raw & { name: string })[]>('metrics/expanded', params)
      return cut(type, rows, limit, offset).map(({ name, visitors, visits, pageviews }) => ({
        name,
        visitors: Number(visitors),
        visits: Number(visits),
        pageviews: Number(pageviews),
      }))
    },
    /** One number by name: how often an event happened, or how many visitors a country had. */
    counts: async (range: Range, type: string, { limit, offset = 0, ...filters }: Page) => {
      const params = { ...only(filters), ...within(range), type, limit, offset }
      const rows = await ask<{ x: string | null; y: number | string }[]>('metrics', params)
      return cut(type, rows, limit, offset).map(({ x, y }) => ({ name: x ?? '', count: Number(y) }))
    },
    /** People on the site in the last 5 minutes. */
    online: async () => Number((await ask<{ visitors?: number }>('active')).visitors ?? 0),
    /** The last 30 minutes. What is ranked comes from the newest 100 views and events. */
    realtime: async () => {
      const { totals, urls, referrers, countries, events } = await askUmami<{
        totals?: Partial<Record<'views' | 'events', number>>
        urls?: Record<string, number>
        referrers?: Record<string, number>
        countries?: Record<string, number>
        events?: { __type: string }[]
      }>(server, `realtime/${site}`, { timezone })
      // Its own total adds up the visitors of each minute. The list has everyone once.
      const people = (events ?? []).filter((one) => one.__type === 'session').length
      const all = (events ?? []).length - people < 100
      return {
        visitors: all ? people : null,
        views: Number(totals?.views ?? 0),
        events: all ? Number(totals?.events ?? 0) : null,
        urls,
        referrers,
        countries,
      }
    },
  }
}
