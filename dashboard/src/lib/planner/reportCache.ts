import { and, eq } from '@payloadcms/db-postgres/drizzle'
import { createHash } from 'node:crypto'
import type { Payload } from 'payload'

import type { ReportCache } from '@/payload-types'

import { isFinal, recentFor } from '../dates'

/** The same text for the same request, whatever order its keys came in. */
export const normalised = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )

export type Report = Pick<ReportCache, 'source' | 'kind'> & {
  propertyRef: number
  request: object
  dates?: { from: string; to: string; timeZone: string }
}
export type Cached<T> = { result: T; fetchedAt: Date; fromGoogle: boolean; problem?: unknown }

/**
 * Google's answer to a request the daily rows can't answer, saved as it came. A report whose last date
 * is final is asked once. Newer ones are asked again after an hour, lists and settings after a day.
 * When Google fails, an older copy is better than nothing: it comes back with the `problem`.
 */
export async function report<T extends object>(
  payload: Payload,
  { source, propertyRef, kind, request, dates }: Report,
  ask: () => Promise<T>,
): Promise<Cached<T>> {
  const { drizzle, tables } = payload.db
  const t = tables.report_cache
  const text = normalised({ kind, request, from: dates?.from, to: dates?.to })
  const requestHash = createHash('sha256').update(text).digest('hex')
  const key = { source, propertyRef, requestHash }
  const [saved] = await drizzle
    .select({ result: t.result, fetchedAt: t.fetchedAt, final: t.final })
    .from(t)
    .where(
      and(eq(t.source, source), eq(t.propertyRef, propertyRef), eq(t.requestHash, requestHash)),
    )
  const old = saved && {
    result: saved.result as T,
    fetchedAt: new Date(saved.fetchedAt as string),
    fromGoogle: false,
  }
  const keep = kind === 'report' ? recentFor() : 24 * 60 * 60_000
  if (old && (saved.final || Date.now() - old.fetchedAt.getTime() < keep)) return old

  const fetchedAt = new Date()
  let result: T
  try {
    result = await ask()
  } catch (problem) {
    if (old) return { ...old, problem }
    throw problem
  }
  const fresh = {
    result,
    fetchedAt: fetchedAt.toISOString(),
    final: Boolean(dates && isFinal(dates.to, dates.timeZone, fetchedAt)),
  }
  await drizzle
    .insert(t)
    .values({ ...key, kind, request, dateStart: dates?.from, dateEnd: dates?.to, ...fresh })
    .onConflictDoUpdate({ target: [t.source, t.propertyRef, t.requestHash], set: fresh })
  return { result, fetchedAt, fromGoogle: true }
}
