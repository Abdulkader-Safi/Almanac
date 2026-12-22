import { and, eq, sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { gscDatasets, searchTypes } from '@/collections/history'
import { ToolError } from '@/mcp/tool'
import type { SyncRun } from '@/payload-types'

import { addDays, monthsBefore } from '../dates'
import { apiDenied, loginEnded } from '../google/errors'
import { reasonOf, type Asking } from '../planner/ensure'
import { ensureGa4, ga4Datasets, saveLastMonth, type Ga4Dataset } from '../planner/ga4'
import { datasets, ensureGsc, unsupported } from '../planner/gsc'
import { zoneOf, type Property } from './runs'

const RUNS_AT_ONCE = 2
const STEPS_AT_ONCE = 4 // per run, each step is one month of one dataset
const RETRIES = 3

type Run = Pick<SyncRun, 'id' | 'source' | 'kind' | 'propertyRef' | 'dateStart' | 'dateEnd'> & {
  startedAt: Date
  attempts: number
}
type Step = (asking: Asking) => Promise<{ googleCalls: number }>

/** Whole months counted back from the last date, the newest first. */
export function months(from: string, to: string) {
  const found: { from: string; to: string }[] = []
  for (let end = to, n = 1; end >= from; n++) {
    const start = addDays(monthsBefore(to, n), 1)
    found.push({ from: start > from ? start : from, to: end })
    end = addDays(start, -1)
  }
  return found
}

function stepsOf(payload: Payload, property: Property, { kind, dateStart, dateEnd }: Run): Step[] {
  const spans = months(dateStart, dateEnd)
  if ('siteUrl' in property) {
    const pairs = searchTypes.flatMap((searchType) =>
      gscDatasets
        .filter((dataset) => !unsupported(searchType, datasets[dataset]))
        .map((dataset) => ({ searchType, dataset })),
    )
    const base = { property: property.id, siteUrl: property.siteUrl }
    return spans.flatMap((span) =>
      pairs.map(
        (pair) => (asking: Asking) => ensureGsc(payload, { ...base, ...pair, ...span, ...asking }),
      ),
    )
  }
  const base = {
    property: property.id,
    propertyId: property.propertyId,
    timeZone: zoneOf(property),
  }
  const names = Object.keys(ga4Datasets) as Ga4Dataset[]
  const ensure = (work: typeof ensureGa4 | typeof saveLastMonth, span: (typeof spans)[number]) =>
    names.map(
      (dataset) => (asking: Asking) => work(payload, { ...base, dataset, ...span, ...asking }),
    )
  return [
    ...spans.flatMap((span) => ensure(ensureGa4, span)),
    ...(kind === 'resync' ? [] : ensure(saveLastMonth, { from: dateStart, to: dateEnd })),
  ]
}

/** Takes the next run in line. What an admin waits for goes first, a backfill last. */
async function claim(payload: Payload): Promise<Run | undefined> {
  const { rows } = await payload.db.drizzle.execute(sql`
    update sync_runs set status = 'running', wait_until = null, updated_at = now(),
      started_at = coalesce(started_at, now())
    where id = (
      select id from sync_runs
      where status in ('queued', 'paused_quota') and (wait_until is null or wait_until <= now())
      order by array_position(array['resync', 'nightly', 'backfill'], kind::text), id
      limit 1 for update skip locked)
    returning id, source, kind, property_ref as "propertyRef", date_start::text as "dateStart",
      date_end::text as "dateEnd", started_at as "startedAt", attempts`)
  const run = rows[0]
  return run && ({ ...run, startedAt: new Date(run.startedAt as string) } as Run)
}

const nextHour = () => new Date(Math.ceil((Date.now() + 1) / 3_600_000) * 3_600_000)

/** Works on one run until it is finished, stops on an error, or `until` has passed. */
async function work(payload: Payload, run: Run, until: number) {
  const { drizzle, tables } = payload.db
  const t = tables.sync_runs
  const p = run.source === 'gsc' ? tables.gsc_properties : tables.ga4_properties
  /** Changes the run unless it was stopped meanwhile. */
  const update = async (set: Record<string, unknown>) => {
    const mine = and(eq(t.id, run.id), eq(t.status, 'running'))
    const changed = await drizzle.update(t).set(set).where(mine).returning({ id: t.id })
    return changed.length > 0
  }
  const onProperty = (set: Record<string, unknown>) =>
    drizzle.update(p).set(set).where(eq(p.id, run.propertyRef))
  const backfill = run.kind === 'backfill'
  const now = () => new Date().toISOString()
  const fail = async (error: string) => {
    if (!(await update({ status: 'failed', error, finishedAt: now() }))) return
    await onProperty({ lastError: error, ...(backfill && { backfillStatus: 'failed' }) })
  }

  const property = (await payload.findByID({
    collection: `${run.source}-properties`,
    id: run.propertyRef,
    depth: 0,
    disableErrors: true,
  })) as Property | null
  if (!property?.enabled) return fail('The property was switched off.')
  if (backfill) await onProperty({ backfillStatus: 'running' })

  if (run.kind === 'resync') {
    // Saved reports with these dates in them are asked again too, the next time someone wants them.
    await drizzle.execute(sql`
      update report_cache set final = false
      where source = ${run.source} and property_ref = ${run.propertyRef} and kind = 'report'
        and date_start <= ${run.dateEnd} and date_end >= ${run.dateStart}`)
  }
  const steps = stepsOf(payload, property, run)
  let next = 0
  let done = 0
  let stop = false
  let fetched = false
  let calls = 0
  const asking: Asking = {
    sync: true,
    since: run.startedAt,
    again: !backfill,
    onCall: () => calls++,
  }
  const save = async () => {
    const googleCalls = sql`${t.googleCalls} + ${calls}`
    calls = 0
    const percent = Math.floor((done / steps.length) * 100)
    const progress = sql`greatest(${t.progress}, ${percent}::int)` // a restart counts from the start again
    if (!(await update({ progress, googleCalls }))) stop = true
    else if (backfill) {
      await onProperty({
        backfillProgress: sql`greatest(${p.backfillProgress}, ${percent}::int)`,
      })
    }
  }
  const worker = async () => {
    while (!stop && next < steps.length && Date.now() < until) {
      try {
        const { googleCalls } = await steps[next++](asking)
        done++
        fetched ||= googleCalls > 0
        if (googleCalls || done === steps.length) await save()
      } catch (error) {
        stop = true
        throw error
      }
    }
  }
  const all = await Promise.allSettled(Array.from({ length: STEPS_AT_ONCE }, worker))
  await save()

  const failed = all.find((result) => result.status === 'rejected')
  if (!failed) {
    if (done < steps.length) {
      await update({ attempts: 0 })
      return // out of time, or stopped. The next round goes on.
    }
    if (await update({ status: 'done', progress: 100, error: null, finishedAt: now() })) {
      await onProperty({
        lastSyncAt: now(),
        lastError: null,
        ...(backfill && { backfillStatus: 'done', backfillProgress: 100 }),
      })
    }
    return
  }

  const error = failed.reason as { status?: number; quota?: boolean; until?: Date }
  const reason = reasonOf(error, undefined, run.source)
  payload.logger.warn(`Sync run ${run.id} of ${run.source} ${run.propertyRef} stopped: ${reason}`)
  if (error.quota) {
    await update({
      status: 'paused_quota',
      error: reason,
      attempts: 0,
      waitUntil: (error.until ?? nextHour()).toISOString(),
    })
    return
  }
  const attempts = (fetched ? 0 : run.attempts) + 1
  // Trying again only helps when Google or the network was down.
  const hopeless =
    error instanceof ToolError ||
    apiDenied(error) ||
    loginEnded(error) ||
    (error.status !== undefined && error.status < 500)
  if (hopeless || attempts > RETRIES) return fail(reason)
  const wait = 60_000 * 2 ** (attempts - 1)
  const waitUntil = new Date(Date.now() + wait).toISOString()
  await update({ status: 'queued', error: reason, attempts, waitUntil })
}

/**
 * Works through the runs that are due, for about `forMs`. A run that isn't finished by then goes on in
 * the next round, so a long backfill never holds up the worker's other jobs.
 */
export async function runDue(payload: Payload, forMs: number) {
  const until = Date.now() + forMs
  // Only one worker runs, so a run that is still "running" was left by a round that ended.
  await payload.db.drizzle.execute(
    sql`update sync_runs set status = 'queued' where status = 'running'`,
  )
  const lane = async () => {
    for (let run; Date.now() < until && (run = await claim(payload));) {
      await work(payload, run, until)
    }
  }
  await Promise.all(Array.from({ length: RUNS_AT_ONCE }, lane))
}
