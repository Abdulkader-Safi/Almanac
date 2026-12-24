import type { Payload } from 'payload'

import { canSee } from '@/access/canSee'
import { active, nameOf, sourceOf, type Property, type Source } from '@/lib/sync/runs'
import { months } from '@/lib/sync/work'
import type { GoogleConnection, SyncRun, User } from '@/payload-types'

import { kinds } from '../users/data'

export const titles: Record<Source, string> = { gsc: 'GSC properties', ga4: 'GA4 properties' }
export const isSource = (text: string): text is Source => Object.hasOwn(titles, text)

export type State = 'failed' | 'paused' | 'backfilling' | 'queued' | 'synced' | 'off'
/** In the order of the list: what needs a look comes first. */
export const states: State[] = ['failed', 'paused', 'backfilling', 'queued', 'synced', 'off']

/** A run that isn't finished says more than the property's own fields: those don't know a pause. */
export function stateOf(property: Property, unfinished: Pick<SyncRun, 'status'>[]): State {
  if (!property.enabled) return 'off'
  if (!property.activeConnection) return 'failed'
  if (unfinished.some((run) => run.status === 'paused_quota')) return 'paused'
  if (property.backfillStatus === 'running') return 'backfilling'
  if (property.backfillStatus === 'queued') return 'queued'
  if (property.backfillStatus === 'failed' || property.lastError) return 'failed'
  return property.lastSyncAt ? 'synced' : 'queued'
}

/** The months a backfill has finished, newest first. The progress is rounded down, so this never says too many. */
export function monthsDone(run: Pick<SyncRun, 'dateStart' | 'dateEnd' | 'progress'>) {
  const all = months(run.dateStart, run.dateEnd)
  const done = Math.floor((run.progress / 100) * all.length)
  return { all, done }
}

export { nameOf }
export const historyOf = ({ historyFrom, historyTo }: Property) =>
  historyFrom && historyTo ? `${historyFrom} to ${historyTo}` : null

/** Users who can ask about a property: it is on their list and their account works. */
export const canAsk = (users: User[], property: Property) => {
  const list = sourceOf(property) === 'gsc' ? 'gscProperties' : 'ga4Properties'
  return users.filter(
    (user) =>
      user.role === 'user' &&
      !user.disabled &&
      ((user[list] ?? []) as number[]).includes(property.id),
  )
}

/** What both pages need besides the properties. Holds no secret. */
export async function loadAround(payload: Payload, source: Source) {
  const all = { pagination: false, depth: 0 } as const
  const [connections, users, unfinished] = await Promise.all([
    payload.find({
      ...all,
      collection: 'google-connections',
      sort: 'createdAt',
      select: { email: true, kind: true, status: true },
    }),
    payload.find({ ...all, collection: 'users', sort: 'name' }),
    payload.find({
      ...all,
      collection: 'sync-runs',
      where: { source: { equals: source }, status: { in: active } },
    }),
  ])
  return {
    connections: connections.docs as Pick<GoogleConnection, 'id' | 'email' | 'kind' | 'status'>[],
    users: users.docs,
    unfinished: unfinished.docs,
  }
}

export type Row = {
  id: number
  name: string
  detail: string
  /** "Asia/Kuwait, KWD". Only GA4 has it. */
  zone: string | null
  enabled: boolean
  history: string | null
  state: State
  percent: number
  lastSyncAt: string | null
  users: number
  /** Emails of the connections that can read it. */
  connections: string[]
}

/** For a user: their own properties, and nothing about connections or other people. */
export async function loadRows(payload: Payload, source: Source, user: User) {
  const admin = user.role === 'admin'
  const [{ docs }, { connections, users, unfinished }] = await Promise.all([
    payload.find({
      collection: `${source}-properties`,
      where: admin ? {} : canSee(user, source),
      pagination: false,
      depth: 0,
    }),
    admin ? loadAround(payload, source) : { connections: [], users: [], unfinished: [] },
  ])
  const emails = new Map(connections.map((c) => [c.id, c.email]))
  const rows = (docs as Property[]).map((property): Row => {
    const runs = unfinished.filter((run) => run.propertyRef === property.id)
    const gsc = 'siteUrl' in property
    return {
      id: property.id,
      name: nameOf(property),
      detail: gsc
        ? kinds[property.propertyType]
        : [property.propertyId.replace('properties/', ''), property.accountName]
            .filter(Boolean)
            .join(', '),
      zone: gsc ? null : [property.timeZone, property.currencyCode].filter(Boolean).join(', '),
      enabled: property.enabled,
      history: historyOf(property),
      state: stateOf(property, runs),
      percent: property.backfillProgress ?? 0,
      lastSyncAt: property.lastSyncAt ?? null,
      users: canAsk(users, property).length,
      connections: (property.access ?? []).flatMap((a) => emails.get(a.connection as number) ?? []),
    }
  })
  const plain = (name: string) => name.replace(/^(sc-domain:|https?:\/\/)/, '')
  rows.sort(
    (a, b) =>
      (admin ? states.indexOf(a.state) - states.indexOf(b.state) : 0) ||
      plain(a.name).localeCompare(plain(b.name), 'en'),
  )
  return { rows, busy: unfinished.length > 0 }
}
