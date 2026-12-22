import { and, between, eq, inArray, sql } from '@payloadcms/db-postgres/drizzle'
import type { OAuth2Client } from 'google-auth-library'
import { searchconsole } from 'googleapis/build/src/apis/searchconsole'
import type { Payload } from 'payload'

import { saveGscRows, type GscRow } from '@/db/gscRows'
import { ToolError } from '@/mcp/tool'

import { addDays, dateIn, datesFrom, GSC_TIME_ZONE, isFresh } from '../dates'
import { googleError } from '../google/errors'
import { callGoogle } from '../google/limiter'
import { withLogin } from './withLogin'

export type SearchType = GscRow['searchType']
export type Dataset = GscRow['dataset']
type Dimension = 'query' | 'page' | 'country' | 'device'

export const datasets: Record<Dataset, Dimension[]> = {
  total: [],
  query: ['query'],
  page: ['page'],
  country: ['country'],
  device: ['device'],
  query_page: ['query', 'page'],
}
const names: Record<SearchType, string> = {
  web: 'web search',
  image: 'image search',
  video: 'video search',
  news: 'the News tab',
  discover: 'Discover',
  googleNews: 'Google News',
}

/** Google refuses these pairs. */
export const unsupported = (searchType: SearchType, dimensions: string[]) => {
  const refused: Partial<Record<SearchType, string[]>> = {
    discover: ['query', 'device'],
    googleNews: ['query'],
  }
  return dimensions.find((dimension) => refused[searchType]?.includes(dimension))
}
export function mustSupport(searchType: SearchType, dimensions: string[]) {
  const dimension = unsupported(searchType, dimensions)
  if (dimension) {
    throw new ToolError(`Google doesn't break ${names[searchType]} down by ${dimension}.`)
  }
}

const PAGE = 25_000 // the most rows Google sends at once
const DAY_CAP = 50_000 // the most it has for one day and search type
const AT_ONCE = 4
const PIECE = 31 // days in one request

/** The first date Google still has: it keeps 16 months. */
export function oldestGscDate(today: string) {
  const [y, m, d] = today.split('-').map(Number)
  const lastOfMonth = new Date(Date.UTC(y, m - 16, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 17, Math.min(d, lastOfMonth))).toISOString().slice(0, 10)
}

/** Joins dates that follow each other into ranges of at most `max` days, the newest range first. */
export function ranges(dates: string[], max = Infinity) {
  const found: { from: string; to: string; days: number }[] = []
  for (const date of [...dates].sort().reverse()) {
    const last = found.at(-1)
    if (last && last.days < max && addDays(date, 1) === last.from) {
      last.from = date
      last.days++
    } else found.push({ from: date, to: date, days: 1 })
  }
  return found
}
export const inWords = (dates: string[]) =>
  ranges(dates)
    .reverse()
    .map(({ from, to }) => (from === to ? from : `${from} to ${to}`))
    .join(', ')

export type Need = {
  property: number
  siteUrl: string
  searchType: SearchType
  dataset: Dataset
  from: string
  to: string
  /** Background work: waits for its turn, and any failure is thrown. */
  sync?: boolean
  /** Ends the waiting. What was saved until then still counts. */
  signal?: AbortSignal
  /** Told about every request to Google, also when the answer fails. */
  onCall?: () => void
}
/** Where an answer comes from, for the result's `meta`. */
export type Origin = {
  source: 'history' | 'google' | 'mixed'
  googleCalls: number
  /** The oldest fetch in the answer. */
  fetchedAt: Date | null
  /** The last date with numbers. */
  dataThrough: string | null
  truncated: boolean
  /** What the reader has to know about the dates, in plain words. */
  notes: string[]
}

type Covered = { fetchedAt: Date; rowCount: number; truncated: boolean }

async function readCoverage(payload: Payload, need: Need) {
  const t = payload.db.tables.coverage
  const rows = await payload.db.drizzle
    .select()
    .from(t)
    .where(
      and(
        eq(t.source, 'gsc'),
        eq(t.propertyRef, need.property),
        eq(t.dataset, `${need.searchType}:${need.dataset}`),
        between(t.date, need.from, need.to),
      ),
    )
  return new Map(
    rows.map((row): [string, Covered] => [
      row.date as string,
      {
        fetchedAt: new Date(row.fetchedAt as string),
        rowCount: Number(row.rowCount),
        truncated: Boolean(row.truncated),
      },
    ]),
  )
}

/** Asks Google for every row of one range of dates. */
async function fetchRows(
  payload: Payload,
  auth: OAuth2Client,
  need: Need,
  { from, to }: { from: string; to: string },
  onCall: () => void,
) {
  const { property, siteUrl, searchType, dataset, sync, signal } = need
  const dimensions = datasets[dataset]
  const api = searchconsole({ version: 'v1', auth })
  const rows: GscRow[] = []
  for (let startRow = 0; ; startRow += PAGE) {
    const requestBody = {
      startDate: from,
      endDate: to,
      type: searchType,
      dimensions: ['date', ...dimensions],
      dataState: 'all', // with the newest, unfinished days, as Search Console itself shows them
      rowLimit: PAGE,
      startRow,
    }
    const { data } = await callGoogle(
      payload,
      { source: 'gsc', propertyRef: property, sync },
      () => {
        onCall()
        return api.searchanalytics.query({ siteUrl, requestBody }, { signal, retry: false })
      },
      signal,
    )
    for (const { keys, clicks, impressions, ctr, position } of data.rows ?? []) {
      rows.push({
        property,
        searchType,
        dataset,
        date: keys![0],
        ...Object.fromEntries(dimensions.map((name, i) => [name, keys![i + 1]])),
        clicks: clicks ?? 0,
        impressions: impressions ?? 0,
        ctr: ctr ?? 0,
        position: position ?? 0, // Discover and Google News have none
      })
    }
    if ((data.rows?.length ?? 0) < PAGE) return rows
  }
}

/** Replaces the saved rows of these dates, and records that they were fetched. */
async function saveDates(
  payload: Payload,
  need: Need,
  dates: string[],
  rows: GscRow[],
  fetchedAt: Date,
) {
  const { property, searchType, dataset } = need
  const { drizzle, tables } = payload.db
  const { gsc_rows: r, coverage: c, gsc_properties: p } = tables
  const counts = new Map(dates.map((date) => [date, 0]))
  for (const { date } of rows) counts.set(date, (counts.get(date) ?? 0) + 1)
  // Only dates that came back with rows. An empty answer never deletes what is saved.
  const full = dates.filter((date) => counts.get(date))

  await drizzle.transaction(async (tx) => {
    const name = `almanac:gsc:${property}:${searchType}:${dataset}`
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${name}))`)
    if (full.length) {
      await tx
        .delete(r)
        .where(
          and(
            eq(r.property, property),
            eq(r.searchType, searchType),
            eq(r.dataset, dataset),
            inArray(r.date, full),
          ),
        )
      await saveGscRows(tx, tables, rows)
      await tx
        .update(p)
        .set({
          historyFrom: sql`least(${p.historyFrom}, ${full[0]}::date)`,
          historyTo: sql`greatest(${p.historyTo}, ${full.at(-1)}::date)`,
        })
        .where(eq(p.id, property))
    }
    await tx
      .insert(c)
      .values(
        dates.map((date) => ({
          source: 'gsc',
          propertyRef: property,
          dataset: `${searchType}:${dataset}`,
          date,
          fetchedAt: fetchedAt.toISOString(),
          rowCount: counts.get(date),
          truncated: counts.get(date)! >= DAY_CAP,
        })),
      )
      .onConflictDoUpdate({
        target: [c.source, c.propertyRef, c.dataset, c.date],
        set: {
          fetchedAt: sql`excluded.fetched_at`,
          // An empty answer keeps the older rows, so it keeps their count too.
          rowCount: sql`case when excluded.row_count = 0 then ${c.rowCount} else excluded.row_count end`,
          truncated: sql`case when excluded.row_count = 0 then ${c.truncated} else excluded.truncated end`,
        },
      })
  })
}

/** What went wrong with Google, in words a person can act on. */
export function reasonOf(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return 'Google took too long to answer.'
  if (error instanceof ToolError) return error.message
  const { status, message } = (error ?? {}) as { status?: number; message?: string }
  if (status === 400) return `Google refused the request: ${message}`
  return googleError(error, 'Search Console API')
}

/**
 * Makes sure history holds these dates: fetches the ones that are missing or out of date, and nothing
 * else. When Google fails, the saved dates still answer and `notes` says what is missing.
 */
export async function ensureGsc(payload: Payload, need: Need): Promise<Origin> {
  mustSupport(need.searchType, datasets[need.dataset])
  const now = new Date()
  const today = dateIn(GSC_TIME_ZONE, now)
  const oldest = oldestGscDate(today)
  const dates = datesFrom(need.from, need.to < today ? need.to : today)
  const before = await readCoverage(payload, need)
  const wanted = dates.filter((date) => {
    const saved = before.get(date)
    return date >= oldest && !(saved && isFresh(date, saved.fetchedAt, GSC_TIME_ZONE, now))
  })

  let googleCalls = 0
  let problem: string | null = null
  const left = new Set(ranges(wanted, PIECE))
  if (left.size) {
    try {
      await withLogin(payload, { collection: 'gsc-properties', id: need.property }, (auth) => {
        const queue = [...left]
        let stop = false
        const worker = async () => {
          for (let piece; !stop && (piece = queue.shift());) {
            try {
              const fetchedAt = new Date()
              const rows = await fetchRows(payload, auth, need, piece, () => {
                googleCalls++
                need.onCall?.()
              })
              await saveDates(payload, need, datesFrom(piece.from, piece.to), rows, fetchedAt)
              left.delete(piece)
            } catch (error) {
              stop = true
              throw error
            }
          }
        }
        return Promise.allSettled(Array.from({ length: AT_ONCE }, worker)).then((all) => {
          const failed = all.find((result) => result.status === 'rejected')
          if (failed) throw failed.reason
        })
      })
    } catch (error) {
      if (need.sync) throw error
      problem = reasonOf(error, need.signal)
      const detail = error instanceof Error ? error.message : 'unknown error'
      payload.logger.warn(`GSC fetch failed for property ${need.property}: ${detail}`)
    }
  }

  const after = wanted.length ? await readCoverage(payload, need) : before
  const covered = dates.filter((date) => after.has(date))
  if (problem && !covered.length) throw new ToolError(problem)
  const notes: string[] = []
  const lost = [...left].flatMap(({ from, to }) => datesFrom(from, to))
  const absent = lost.filter((date) => !after.has(date))
  const stale = lost.filter((date) => after.has(date))
  if (absent.length) notes.push(`${problem} These dates are left out: ${inWords(absent)}.`)
  if (stale.length) notes.push(`${problem} These dates may be out of date: ${inWords(stale)}.`)
  const gone = dates.filter((date) => date < oldest && !after.has(date))
  if (gone.length) {
    notes.push(
      `Google keeps 16 months, and Almanac has nothing saved for ${inWords(gone)}. Those dates are left out.`,
    )
  }
  const truncated = covered.filter((date) => after.get(date)!.truncated)
  if (truncated.length) {
    notes.push(`Google left out the smallest rows of the busiest days: ${inWords(truncated)}.`)
  }

  const fetched = new Set(wanted.filter((date) => !lost.includes(date)))
  const times = covered.map((date) => after.get(date)!.fetchedAt.getTime())
  return {
    source: !fetched.size ? 'history' : covered.every((d) => fetched.has(d)) ? 'google' : 'mixed',
    googleCalls,
    fetchedAt: times.length ? new Date(Math.min(...times)) : null,
    dataThrough: covered.filter((date) => after.get(date)!.rowCount).at(-1) ?? null,
    truncated: truncated.length > 0,
    notes,
  }
}
