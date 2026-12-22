import type { Endpoint, PayloadRequest } from 'payload'

import { audit } from '../lib/audit'
import { resolveDate } from '../lib/dates'
import { exclusively } from '../lib/google/connections'
import { propertyKey } from '../lib/propertyKey'
import { queueRun, resyncLimits, retry, zoneOf, type Property } from '../lib/sync/runs'
import type { SyncRun } from '../payload-types'
import { forAdmins } from './connections'

const refuse = (error: string, status = 400) => Response.json({ error }, { status })

/** Puts a run in line for the property in the path, with its audit entry. `queue` may refuse in words. */
async function enqueue(
  { payload, routeParams, user }: PayloadRequest,
  queue: (req: PayloadRequest, property: Property) => Promise<SyncRun | string | null>,
) {
  const { source } = routeParams ?? {}
  if (source !== 'gsc' && source !== 'ga4') return refuse('No such property.', 404)
  return exclusively(payload, async (req) => {
    const property = (await payload.findByID({
      collection: `${source}-properties`,
      id: Number(routeParams?.id) || 0,
      depth: 0,
      disableErrors: true,
      req,
    })) as Property | null
    if (!property) return refuse('No such property.', 404)
    if (!property.enabled) return refuse('This property is off. Turn it on first.')
    const run = await queue(req, property)
    if (!run) return refuse('A sync like this is already waiting or running.', 409)
    if (typeof run === 'string') return refuse(run)
    await audit(req, user!, {
      kind: 'admin_action',
      tool: 'resync',
      properties: [propertyKey(property)],
      args: { start: run.dateStart, end: run.dateEnd },
    })
    return Response.json({ id: run.id })
  })
}

/** Under /api/properties/:source/:id, where source is "gsc" or "ga4" */
export const propertyEndpoints: Endpoint[] = [
  {
    path: '/properties/:source/:id/resync', // { start, end }, both included
    method: 'post',
    handler: forAdmins(async (req) => {
      const body = await req.json?.().catch(() => null)
      return enqueue(req, async (tx, property) => {
        const { from: oldest, to: today } = resyncLimits(property)
        const read = (date: unknown) => resolveDate(String(date), zoneOf(property))
        const from = read(body?.start)
        const to = read(body?.end)
        if (!from || !to || from > to) return 'Pick a first and a last day.'
        if (from < oldest || to > today) return `Pick days from ${oldest} to ${today}.`
        return queueRun(tx, property, 'resync', { from, to }, req.user!.id)
      })
    }),
  },
  {
    path: '/properties/:source/:id/retry', // after a failure
    method: 'post',
    handler: forAdmins((req) => enqueue(req, (tx, property) => retry(tx, property, req.user!.id))),
  },
]
