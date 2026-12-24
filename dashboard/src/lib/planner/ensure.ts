import { and, between, eq, inArray, sql, type SQL } from '@payloadcms/db-postgres/drizzle'
import type { OAuth2Client } from 'google-auth-library'
import type { Payload } from 'payload'

import { ToolError } from '@/mcp/tool'

import { addDays, dateIn, datesFrom, isFresh } from '../dates'
import { googleError } from '../google/errors'
import { withLogin } from './withLogin'

const AT_ONCE = 4
const PIECE = 31 // days in one request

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

/** How a question is asked, for any source. */
export type Asking = {
  /** Background work: waits for its turn, and any failure is thrown. */
  sync?: boolean
  /** A copy fetched since this time counts as fresh, so work that stopped halfway goes on from there. */
  since?: Date
  /** Asks Google again for every date, saved or final, that wasn't fetched since `since`. */
  again?: boolean
  /** Ends the waiting. What was saved until then still counts. */
  signal?: AbortSignal
  /** Told about every request to Google, also when the answer fails. */
  onCall?: () => void
}
/** Where an answer comes from, for the result's `meta`. */
export type Origin = {
  source: 'history' | 'google' | 'mixed' | 'umami'
  googleCalls: number
  /** The oldest fetch in the answer. */
  fetchedAt: Date | null
  /** The last date with numbers. */
  dataThrough: string | null
  truncated: boolean
  /** What the reader has to know about the dates, in plain words. */
  notes: string[]
}

type Tx = Parameters<Parameters<Payload['db']['drizzle']['transaction']>[0]>[0]
type Table = Payload['db']['tables'][string]

/** What one kind of daily rows needs: where they come from and where they are kept. */
export type Rows<Row extends { date: string }> = {
  source: 'gsc' | 'ga4'
  property: number
  /** The name in `coverage`. */
  dataset: string
  timeZone: string
  /** The first date worth asking for, and the reason in words. */
  oldest: string
  limits: string
  fetch: (
    auth: OAuth2Client,
    dates: { from: string; to: string },
    onCall: () => void,
  ) => Promise<{
    rows: Row[]
    /** Whether Google left out rows of a date. */
    cut: (date: string, count: number) => boolean
  }>
  table: Table
  /** Picks the rows of this dataset out of `table`, whatever their date. */
  these: SQL
  save: (tx: Tx, rows: Row[]) => Promise<void>
}

type Covered = { fetchedAt: Date; rowCount: number; truncated: boolean }

async function readCoverage(
  payload: Payload,
  { source, property, dataset }: Pick<Rows<never>, 'source' | 'property' | 'dataset'>,
  { from, to }: { from: string; to: string },
) {
  const t = payload.db.tables.coverage
  const rows = await payload.db.drizzle
    .select()
    .from(t)
    .where(
      and(
        eq(t.source, source),
        eq(t.propertyRef, property),
        eq(t.dataset, dataset),
        between(t.date, from, to),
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

/** Replaces the saved rows of these dates, and records that they were fetched. */
async function saveDates<Row extends { date: string }>(
  payload: Payload,
  { source, property, dataset, table, these, save }: Rows<Row>,
  dates: string[],
  { rows, cut }: Awaited<ReturnType<Rows<Row>['fetch']>>,
  fetchedAt: Date,
) {
  const { drizzle, tables } = payload.db
  const c = tables.coverage
  const p = source === 'gsc' ? tables.gsc_properties : tables.ga4_properties
  const counts = new Map(dates.map((date) => [date, 0]))
  for (const { date } of rows) counts.set(date, (counts.get(date) ?? 0) + 1)
  // Only dates that came back with rows. An empty answer never deletes what is saved.
  const full = dates.filter((date) => counts.get(date))

  await drizzle.transaction(async (tx) => {
    const name = `almanac:${source}:${property}:${dataset}`
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${name}))`)
    if (full.length) {
      await tx.delete(table).where(and(these, inArray(table.date, full)))
      await save(tx, rows)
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
          source,
          propertyRef: property,
          dataset,
          date,
          fetchedAt: fetchedAt.toISOString(),
          rowCount: counts.get(date),
          truncated: cut(date, counts.get(date)!),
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

const apis = { gsc: 'Search Console API', ga4: 'Google Analytics API' }

/** What went wrong with Google, in words a person can act on. */
export function reasonOf(error: unknown, signal?: AbortSignal, source: keyof typeof apis = 'gsc') {
  if (signal?.aborted) return 'Google took too long to answer.'
  if (error instanceof ToolError) return error.message
  const { status, message } = (error ?? {}) as { status?: number; message?: string }
  if (status === 400) return `Google refused the request: ${message}`
  return googleError(error, apis[source])
}

/**
 * Makes sure history holds these dates: fetches the ones that are missing or out of date, and nothing
 * else. When Google fails, the saved dates still answer and `notes` says what is missing.
 */
export async function ensureDates<Row extends { date: string }>(
  payload: Payload,
  need: Asking & { from: string; to: string },
  what: Rows<Row>,
): Promise<Origin> {
  const { source, property, timeZone, oldest } = what
  const now = new Date()
  const today = dateIn(timeZone, now)
  const dates = datesFrom(need.from, need.to < today ? need.to : today)
  const before = await readCoverage(payload, what, need)
  const wanted = dates.filter((date) => {
    const fetchedAt = before.get(date)?.fetchedAt
    if (date < oldest) return false
    if (!fetchedAt) return true
    if (need.since && fetchedAt >= need.since) return false
    return need.again || !isFresh(date, fetchedAt, timeZone, now)
  })

  let googleCalls = 0
  let problem: string | null = null
  const left = new Set(ranges(wanted, PIECE))
  if (left.size) {
    try {
      await withLogin(payload, { collection: `${source}-properties`, id: property }, (auth) => {
        const queue = [...left]
        let stop = false
        const worker = async () => {
          for (let piece; !stop && (piece = queue.shift());) {
            try {
              const fetchedAt = new Date()
              const answer = await what.fetch(auth, piece, () => {
                googleCalls++
                need.onCall?.()
              })
              await saveDates(payload, what, datesFrom(piece.from, piece.to), answer, fetchedAt)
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
      problem = reasonOf(error, need.signal, source)
      const detail = error instanceof Error ? error.message : 'unknown error'
      payload.logger.warn(`${source} fetch failed for property ${property}: ${detail}`)
    }
  }

  const after = wanted.length ? await readCoverage(payload, what, need) : before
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
      `${what.limits}, and Almanac has nothing saved for ${inWords(gone)}. Those dates are left out.`,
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
