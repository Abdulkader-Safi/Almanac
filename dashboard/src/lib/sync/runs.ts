import type { Payload, PayloadRequest } from 'payload'

import type { Ga4Property, GscProperty, SyncRun } from '@/payload-types'

import {
  addDays,
  dateIn,
  GSC_TIME_ZONE,
  monthsBefore,
  OLDEST_GA4_DATE,
  oldestGscDate,
  setting,
} from '../dates'

export type Property = GscProperty | Ga4Property
export type Source = SyncRun['source']
type Req = Partial<PayloadRequest> & { payload: Payload }

export const sourceOf = (property: Property): Source => ('siteUrl' in property ? 'gsc' : 'ga4')
export const nameOf = (property: Property) =>
  'siteUrl' in property ? property.siteUrl : property.displayName
/** The time zone a property's dates are in. Pacific is Google's own fallback for GA4. */
export const zoneOf = (property: Property) =>
  ('siteUrl' in property ? null : property.timeZone) || GSC_TIME_ZONE

export const backfillMonths = () => setting('ALMANAC_BACKFILL_MONTHS', 16)
export const active: SyncRun['status'][] = ['queued', 'running', 'paused_quota']

const activeRuns = (property: Property) => ({
  source: { equals: sourceOf(property) },
  propertyRef: { equals: property.id },
  status: { in: active },
})

/** Puts a run in line for the worker, unless one of its kind is already waiting or busy. */
export async function queueRun(
  req: Req,
  property: Property,
  kind: SyncRun['kind'],
  { from, to }: { from: string; to: string },
  askedBy?: number,
) {
  const where = { ...activeRuns(property), kind: { equals: kind } }
  const { totalDocs } = await req.payload.count({ collection: 'sync-runs', where, req })
  if (totalDocs) return null
  return req.payload.create({
    collection: 'sync-runs',
    data: {
      source: sourceOf(property),
      propertyRef: property.id,
      kind,
      dateStart: from,
      dateEnd: to,
      status: 'queued',
      progress: 0,
      googleCalls: 0,
      attempts: 0,
      askedBy,
    },
    depth: 0,
    req,
  })
}

export function queueBackfill(req: Req, property: Property, askedBy?: number) {
  const to = dateIn(zoneOf(property))
  const from = addDays(monthsBefore(to, backfillMonths()), 1)
  return queueRun(req, property, 'backfill', { from, to }, askedBy)
}

/** The dates an admin can re-sync: what Google still has. */
export function resyncLimits(property: Property) {
  const to = dateIn(zoneOf(property))
  return { from: 'siteUrl' in property ? oldestGscDate(to) : OLDEST_GA4_DATE, to }
}

/** Puts the work that failed last in line again. After a longer stop it also covers the days between. */
export async function retry(req: Req, property: Property, askedBy: number) {
  if (property.backfillStatus === 'failed') {
    const run = await queueBackfill(req, property, askedBy)
    const collection = `${sourceOf(property)}-properties` as const
    await req.payload.update({
      collection,
      id: property.id,
      data: { backfillStatus: 'queued' },
      req,
    })
    return run
  }
  const { docs } = await req.payload.find({
    collection: 'sync-runs',
    where: {
      source: { equals: sourceOf(property) },
      propertyRef: { equals: property.id },
      status: { equals: 'failed' },
    },
    sort: '-id',
    limit: 1,
    depth: 0,
    req,
  })
  if (docs[0]?.kind === 'resync') {
    const { dateStart, dateEnd } = docs[0]
    return queueRun(req, property, 'resync', { from: dateStart, to: dateEnd }, askedBy)
  }
  const limits = resyncLimits(property)
  const last = dateIn(zoneOf(property), new Date(property.lastSyncAt ?? Date.now()))
  const from = addDays(last, -9)
  return queueRun(
    req,
    property,
    'resync',
    { from: from > limits.from ? from : limits.from, to: limits.to },
    askedBy,
  )
}

/**
 * The week in which Google still counts, plus the days it takes to finish.
 * ponytail: only these days. After a longer stop of the worker, the days between are fetched when
 * someone asks for them, or by switching the property off and on.
 */
export async function queueNightly(payload: Payload) {
  const where = { enabled: { equals: true } }
  for (const collection of ['gsc-properties', 'ga4-properties'] as const) {
    const { docs } = await payload.find({ collection, where, depth: 0, pagination: false })
    for (const property of docs) {
      const to = dateIn(zoneOf(property))
      await queueRun({ payload }, property, 'nightly', { from: addDays(to, -9), to })
    }
  }
}

/** Ends the runs of a property that was switched off. The worker notices before its next request. */
export const stopRuns = (req: Req, property: Property) =>
  req.payload.update({
    collection: 'sync-runs',
    where: activeRuns(property),
    data: {
      status: 'failed',
      error: 'The property was switched off.',
      finishedAt: new Date().toISOString(),
    },
    req,
  })
