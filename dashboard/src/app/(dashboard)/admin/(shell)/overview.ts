import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { inSyncZone, lastNights } from '@/jobs/nightly'
import { active, sourceOf, type Property } from '@/lib/sync/runs'
import type { SyncRun, User } from '@/payload-types'

import { monthsDone, nameOf, stateOf, type State } from './[source]/data'
import { loadConnections } from './connections/data'
import { plural } from './connections/words'
import { loadUmami } from './umami/data'

/** One line under "Not up to date": a property, or all those of one broken login. */
export type LateRow = {
  key: string
  href: string
  title: string
  detail: string
  /** Shown after the detail, as "Last sync 2026-12-19". */
  lastSyncAt: string | null
  state: Exclude<State, 'off' | 'synced'> | 'late'
  percent: number
}
const order: LateRow['state'][] = ['failed', 'late', 'backfilling', 'paused', 'queued']

const newest = (dates: (string | null | undefined)[]) => dates.filter(Boolean).sort().at(-1) ?? null

export async function loadOverview(payload: Payload, user: User) {
  const all = { pagination: false, depth: 0 } as const
  const [night, nightBefore] = lastNights()
  const [connections, { servers }, gsc, ga4, unfinished, users, disabled, latest, figures] =
    await Promise.all([
      loadConnections(payload),
      loadUmami(payload, user),
      payload.find({ ...all, collection: 'gsc-properties' }),
      payload.find({ ...all, collection: 'ga4-properties' }),
      payload.find({ ...all, collection: 'sync-runs', where: { status: { in: active } } }),
      payload.count({ collection: 'users' }),
      payload.count({ collection: 'users', where: { disabled: { equals: true } } }),
      payload.find({
        collection: 'audit-log',
        where: { kind: { equals: 'mcp_call' } },
        sort: ['-at', '-id'],
        limit: 3,
        depth: 0,
      }),
      // Only questions about numbers: whoami and the list of properties never need Google.
      payload.db.drizzle.execute(sql`
      select
        (select count(*) from audit_log
          where left(tool, 4) in ('gsc_', 'ga4_') and outcome = 'ok' and source <> 'none'
            and at > now() - interval '7 days')::int as calls,
        (select count(*) from audit_log
          where left(tool, 4) in ('gsc_', 'ga4_') and outcome = 'ok' and source = 'history'
            and at > now() - interval '7 days')::int as from_history,
        (select count(*) from sync_runs
          where kind = 'nightly' and status = 'done' and created_at >= ${night.toISOString()})::int
          as synced,
        (select to_json(min(started_at)) #>> '{}' from sync_runs
          where kind = 'nightly' and created_at >= ${night.toISOString()}) as started,
        (select to_json(max(finished_at)) #>> '{}' from sync_runs
          where kind = 'nightly' and created_at >= ${night.toISOString()}) as finished`),
    ])
  const properties: Property[] = [...gsc.docs, ...ga4.docs]
  const on = properties.filter((p) => p.enabled)

  const rows: LateRow[] = []
  const groups = new Map<number, Property[]>()
  for (const property of on) {
    const source = sourceOf(property)
    const runs = unfinished.docs.filter(
      (run) => run.source === source && run.propertyRef === property.id,
    )
    const known = stateOf(property, runs)
    const { lastSyncAt = null } = property
    // Two nights without a sync means the worker isn't running, whatever the last one said.
    const late = known === 'synced' && new Date(lastSyncAt!) < nightBefore
    if (known === 'off' || (known === 'synced' && !late)) continue

    const broken =
      !property.activeConnection &&
      connections.find(
        (c) =>
          c.status === 'needs_attention' && property.access?.some((a) => a.connection === c.id),
      )
    if (broken) {
      groups.set(broken.id, [...(groups.get(broken.id) ?? []), property])
      continue
    }
    const state = late ? 'late' : (known as LateRow['state'])
    rows.push({
      key: `${source}-${property.id}`,
      href: `/admin/${source}/${property.id}`,
      title: nameOf(property),
      detail: explain(property, state, runs),
      lastSyncAt: state === 'failed' || late ? lastSyncAt : null,
      state,
      percent: property.backfillProgress ?? 0,
    })
  }
  for (const [id, list] of groups) {
    const { email, lastError } = connections.find((c) => c.id === id)!
    rows.push({
      key: `connection-${id}`,
      href: `/admin/connections/${id}`,
      title: `${plural(list.length)} of ${email}`,
      detail: lastError?.startsWith('Google ended')
        ? 'Google login ended'
        : (lastError ?? 'This login stopped working').replace(/\.$/, ''),
      lastSyncAt: newest(list.map((p) => p.lastSyncAt)),
      state: 'failed',
      percent: 0,
    })
  }
  rows.sort(
    (a, b) =>
      order.indexOf(a.state) - order.indexOf(b.state) || a.title.localeCompare(b.title, 'en'),
  )

  const f = figures.rows[0] as Record<string, unknown>
  return {
    connections,
    servers,
    on: on.length,
    shown: properties.length,
    /** Where to switch properties on: the list that has some. */
    list: gsc.docs.length || !ga4.docs.length ? '/admin/gsc' : '/admin/ga4',
    upToDate:
      on.length -
      rows.filter((r) => !r.key.startsWith('connection')).length -
      [...groups.values()].flat().length,
    rows,
    busy: unfinished.docs.length > 0,
    users: users.totalDocs,
    disabled: disabled.totalDocs,
    latest: latest.docs,
    names: new Map(ga4.docs.map((p) => [p.propertyId, p.displayName])),
    calls: Number(f.calls),
    fromHistory: Number(f.from_history),
    synced: Number(f.synced),
    started: f.started ? new Date(f.started as string).toISOString() : null,
    finished: f.finished ? new Date(f.finished as string).toISOString() : null,
  }
}

function explain(property: Property, state: LateRow['state'], runs: SyncRun[]) {
  const word = sourceOf(property) === 'ga4' ? 'GA4 backfill' : 'Backfill'
  const backfill = runs.find((run) => run.kind === 'backfill')
  if (state === 'late') return 'No sync last night'
  if (state === 'failed') {
    if (!property.activeConnection) return 'No connected Google account can read it'
    return (property.lastError ?? 'The last sync failed').replace(/\.$/, '')
  }
  if (state === 'paused') {
    const run = runs.find(({ status }) => status === 'paused_quota')!
    const at = run.waitUntil ? `, goes on at ${inSyncZone(new Date(run.waitUntil)).time}` : ''
    return `${run.kind === 'backfill' ? word : 'Sync'}${at}`
  }
  if (state === 'backfilling' && backfill) {
    const { all, done } = monthsDone(backfill)
    return `${word}, ${done} of ${all.length} months saved`
  }
  return state === 'queued' ? "First backfill hasn't started" : word
}
