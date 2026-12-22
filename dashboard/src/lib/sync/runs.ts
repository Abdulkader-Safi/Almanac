import type { Payload, PayloadRequest } from 'payload'

import type { Ga4Property, GscProperty, SyncRun } from '@/payload-types'

import { addDays, dateIn, GSC_TIME_ZONE, monthsBefore, setting } from '../dates'

export type Property = GscProperty | Ga4Property
export type Source = SyncRun['source']
type Req = Partial<PayloadRequest> & { payload: Payload }

export const sourceOf = (property: Property): Source => ('siteUrl' in property ? 'gsc' : 'ga4')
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
    },
    depth: 0,
    req,
  })
}

export function queueBackfill(req: Req, property: Property) {
  const to = dateIn(zoneOf(property))
  return queueRun(req, property, 'backfill', {
    from: addDays(monthsBefore(to, backfillMonths()), 1),
    to,
  })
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
