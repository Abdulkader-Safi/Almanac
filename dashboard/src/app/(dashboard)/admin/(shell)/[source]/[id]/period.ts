import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { addDays, dateIn, datesFrom, daysBetween } from '@/lib/dates'

/** Whole weeks, so that a period and the one before it have the same weekdays. */
export const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '28', label: 'Last 28 days' },
  { value: '91', label: 'Last 3 months' },
  { value: '182', label: 'Last 6 months' },
  { value: '364', label: 'Last 12 months' },
  { value: '483', label: 'Last 16 months' },
]

export type Range = { from: string; to: string }
/** One spot on the chart: a day, or a week in the longer periods. Null where days are missing. */
export type Point<T> = Range & { now: T | null; before: (T & Range) | null }

/** The saved days of each dataset of a property, oldest first. */
export async function savedDays(payload: Payload, source: 'gsc' | 'ga4', property: number) {
  // One row per dataset: six search types over 16 months are 17,000 dates, and all else waits for them.
  const { rows } = await payload.db.drizzle.execute(sql`
    select dataset, string_agg(date::text, ',' order by date) as dates from coverage
    where source = ${source} and property_ref = ${property} group by dataset`)
  return new Map(
    (rows as { dataset: string; dates: string }[]).map((row) => [
      row.dataset,
      new Set(row.dates.split(',')),
    ]),
  )
}

export const missingIn = (saved: Set<string> | undefined, { from, to }: Range) =>
  datesFrom(from, to).filter((date) => !saved?.has(date)).length

/** The period someone asked for and the one before it, as far as there are saved days. */
export function periodIn(
  saved: Set<string>,
  timeZone: string,
  asked: string | undefined,
  now: Date,
  /** How many of the newest days are not counted yet. Google needs two. */
  behind = 2,
) {
  const days = Number(periods.find(({ value }) => value === asked)?.value ?? 28)
  // Days that are still being counted would look like a fall every time.
  const all = [...saved]
  const settled = addDays(dateIn(timeZone, now), -behind)
  const to = all.filter((date) => date <= settled).at(-1) ?? all.at(-1)!
  // With less history than asked for, the period is as many whole weeks as there are.
  const step = days > 100 ? 7 : 1
  const have = daysBetween(all[0], to) + 1
  const length = Math.max(step, Math.min(days, Math.floor(have / step) * step))
  const range = { from: addDays(to, 1 - length), to }
  const before = { from: addDays(range.from, -length), to: addDays(range.from, -1) }
  const compared = !missingIn(saved, range) && !missingIn(saved, before)

  /** `read` gives the numbers of a range, with how many steps before its end each one is. */
  async function points<T>(read: (within: Range) => Promise<Map<number, T>>, nothing: T) {
    const spots = async (within: Range) => {
      const found = await read(within)
      return Array.from({ length: length / step }, (_, i) => {
        const back = length / step - 1 - i
        const end = addDays(within.to, -back * step)
        const spot = { from: addDays(end, 1 - step), to: end }
        return { ...spot, now: missingIn(saved, spot) ? null : (found.get(back) ?? nothing) }
      })
    }
    const [nows, befores] = await Promise.all([spots(range), compared ? spots(before) : []])
    return nows.map((spot, i): Point<T> => {
      const { now, from, to } = befores[i] ?? {}
      return { ...spot, before: now ? { ...now, from: from!, to: to! } : null }
    })
  }
  return { days, step, length, range, before, compared, missing: missingIn(saved, range), points }
}
