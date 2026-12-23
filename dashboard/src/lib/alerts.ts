import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import type { GoogleConnection } from '@/payload-types'

import { inSyncZone } from '../jobs/nightly'
import { mailOn, trySend, when, type Email } from './mail'
import { propertyKey } from './propertyKey'
import { publicUrl } from './publicUrl'
import { pushDevices, pushToAdmins, type Push } from './push'
import { nameOf, sourceOf, type Property } from './sync/runs'

const HOUR = 3_600_000
const MOST_ROWS = 10

/** What was already told. Kept in Payload's own key-value table. */
type Told = {
  /** Connections that are lost and were mailed about. */
  lost: number[]
  /** Failed syncs up to this moment. */
  syncs: string
  /** Failed requests up to this audit log entry, and when that mail went out. */
  requests: number
  requestsAt: string
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const label = (property: Property) =>
  `${nameOf(property)} (${sourceOf(property) === 'gsc' ? 'Search Console' : 'Google Analytics'})`
const kinds = { backfill: 'First backfill', nightly: 'Nightly sync', resync: 'Re-sync' }

/** Tells every admin what broke since the last time. The worker calls it each minute. */
export async function sendAlerts(payload: Payload, now = new Date()) {
  await alertBy('alerts', mailOn(), payload, now)
  await alertBy('push-alerts', (await pushDevices(payload)).length > 0, payload, now)
}

/** By email or by notification. Each remembers its own, so one that fails doesn't repeat the other. */
async function alertBy(way: 'alerts' | 'push-alerts', on: boolean, payload: Payload, now: Date) {
  if (!on) return payload.kv.delete(way) // turned on again, it starts from that moment
  const { drizzle } = payload.db
  let told = await payload.kv.get<Told>(way)
  if (!told) {
    // Just turned on: what failed before isn't news. A lost connection still is.
    const { rows } = await drizzle.execute(sql`select coalesce(max(id), 0) as id from audit_log`)
    const requests = Number(rows[0].id)
    told = { lost: [], syncs: now.toISOString(), requests, requestsAt: new Date(0).toISOString() }
    await payload.kv.set(way, told)
  }

  const admins = await payload.find({
    collection: 'users',
    where: { role: { equals: 'admin' }, disabled: { not_equals: true } },
    pagination: false,
    depth: 0,
  })
  const to = admins.docs.map(({ email }) => email)
  if (!to.length) return
  /** Marks it as told only once it was sent, so a failure is tried again. */
  const tell = async (news: { email: Email; push: Push } | null, next: Partial<Told>) => {
    if (news) {
      const sent =
        way === 'alerts' ? trySend(payload, to, news.email) : pushToAdmins(payload, news.push)
      if (!(await sent)) return
    }
    told = { ...told!, ...next }
    await payload.kv.set(way, told)
  }

  const { docs: lost } = await payload.find({
    collection: 'google-connections',
    where: { status: { equals: 'needs_attention' } },
    pagination: false,
    depth: 0,
  })
  const properties = (
    await Promise.all(
      (['gsc-properties', 'ga4-properties'] as const).map((collection) =>
        payload.find({
          collection,
          where: { enabled: { equals: true } },
          pagination: false,
          depth: 0,
        }),
      ),
    )
  ).flatMap(({ docs }) => docs as Property[])
  const stoppedBy = ({ id }: GoogleConnection) =>
    properties.filter((p) => !p.activeConnection && p.access?.some((a) => a.connection === id))

  // One that works again leaves the list, so the next time it breaks is news.
  const still = told.lost.filter((id) => lost.some((c) => c.id === id))
  if (still.length < told.lost.length) await tell(null, { lost: still })
  for (const connection of lost) {
    if (told.lost.includes(connection.id)) continue
    const stopped = stoppedBy(connection).length
    const propertyCount = count(stopped, 'property', 'properties')
    const url = publicUrl(`/admin/connections/${connection.id}`)
    await tell(
      {
        push: {
          title: 'Google connection lost',
          body: `${connection.email}, ${propertyCount} stopped. Tap to reconnect.`,
          url,
        },
        email: {
          name: 'connection-lost',
          data: {
            googleEmail: connection.email,
            reason: connection.lastError ?? 'Google ended this login.',
            stoppedCount: String(stopped),
            propertyCount,
            connectionUrl: url,
          },
        },
      },
      { lost: [...told.lost, connection.id] },
    )
  }

  await failedSyncs()
  await failedRequests()

  async function failedSyncs() {
    const { rows } = await drizzle.execute(sql`
      select source, property_ref as id, kind, error, finished_at as at from sync_runs
      where status = 'failed' and finished_at > ${told!.syncs}
      order by finished_at desc`)
    if (!rows.length) return
    // A night's syncs end one after another. Wait for the rest, but no longer than an hour.
    const { rows: busy } = await drizzle.execute(sql`
      select 1 from sync_runs where status in ('queued', 'running') and kind <> 'backfill' limit 1`)
    const first = new Date(rows.at(-1)!.at as string)
    if (busy.length && now.getTime() - first.getTime() < HOUR) return

    const covered = new Set(lost.flatMap(stoppedBy)) // its own mail says so
    const failed = properties.flatMap((property) => {
      const source = 'siteUrl' in property ? 'gsc' : 'ga4'
      // Not when a later sync worked.
      if (!property.lastError || covered.has(property)) return []
      const run = rows.find((r) => r.source === source && Number(r.id) === property.id)
      return run ? [{ property, source, run }] : []
    })
    const summary = `${failed.length} of ${count(properties.length, 'property', 'properties')}`
    // The night covers the last 10 days. Older dates wait for the button on the property's page.
    const whatNext = failed.every(({ run }) => run.kind === 'nightly')
      ? 'It will try again at the next nightly sync.'
      : 'The nightly sync tries only the last 10 days again. For a first backfill or a re-sync, open the property and press "Try again".'
    await tell(
      failed.length
        ? {
            push: {
              title: `Sync failed for ${summary}`,
              body: `${label(failed[0].property)}: ${failed[0].run.error ?? 'Unknown error'}`,
              url: publicUrl('/admin'),
            },
            email: {
              name: 'sync-failed',
              data: { summary, whatNext, overviewUrl: publicUrl('/admin') },
              rows: failed.map(({ property, source, run }) => ({
                property: label(property),
                kindNote:
                  run.kind === 'nightly' ? '' : `${kinds[run.kind as keyof typeof kinds]}. `,
                reason: String(run.error ?? 'Unknown error'),
                lastSyncAt: when(property.lastSyncAt),
                propertyUrl: publicUrl(`/admin/${source}/${property.id}`),
              })),
            },
          }
        : null,
      { syncs: new Date(rows[0].at as string).toISOString() },
    )
  }

  async function failedRequests() {
    if (now.getTime() - Date.parse(told!.requestsAt) < HOUR) return
    const { rows } = await drizzle.execute(sql`
      select user_email, client_name, error, coalesce(properties::text, '[]') as properties,
        count(*)::int as times, min(at) as first, max(at) as last, max(id) as id
      from audit_log
      where kind = 'mcp_call' and outcome = 'error' and id > ${told!.requests}
      group by 1, 2, 3, 4
      order by times desc, last desc`)
    if (!rows.length) return
    const dates = (key: string) => rows.map((row) => new Date(row[key] as string).getTime())
    const [from, until] = [
      inSyncZone(new Date(Math.min(...dates('first')))).time,
      inSyncZone(new Date(Math.max(...dates('last')))).time,
    ]
    const total = rows.reduce((sum, row) => sum + Number(row.times), 0)
    const names = new Map(properties.map((p) => [propertyKey(p), label(p)]))
    await tell(
      {
        push: {
          title: `${count(total, 'request', 'requests')} failed`,
          body: `${rows[0].error ?? 'Unknown error'} Asked by ${rows[0].user_email} from ${rows[0].client_name}.`,
          url: publicUrl('/admin/audit-log?errors=1'),
        },
        email: {
          name: 'requests-failed',
          data: {
            count: count(total, 'request', 'requests'),
            period: from === until ? `at ${from}` : `between ${from} and ${until}`,
            moreCount: rows.length > MOST_ROWS ? String(rows.length - MOST_ROWS) : '',
            auditLogUrl: publicUrl('/admin/audit-log?errors=1'),
          },
          rows: rows.slice(0, MOST_ROWS).map((row) => ({
            reason: String(row.error ?? 'Unknown error'),
            userEmail: String(row.user_email),
            appName: String(row.client_name),
            property:
              (JSON.parse(String(row.properties)) as string[])
                .map((key) => names.get(key) ?? key)
                .join(', ') || 'No property',
            timesNote: Number(row.times) > 1 ? `, ${row.times} times` : '',
          })),
        },
      },
      { requests: Math.max(...rows.map((row) => Number(row.id))), requestsAt: now.toISOString() },
    )
  }
}
