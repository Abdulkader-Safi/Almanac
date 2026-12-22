import type { Payload } from 'payload'

import { propertyCollections } from '@/lib/google/connections'
import { readsFrom } from '@/lib/google/oauth'
import type { Ga4Property, GoogleConnection, GscProperty, User } from '@/payload-types'

const permissions: Record<string, string> = {
  siteOwner: 'Owner',
  siteFullUser: 'Full user',
  siteRestrictedUser: 'Restricted user',
}
/** What Google lets a login do with a property, in words. Analytics doesn't say. */
export const permissionOf = (level?: string | null) =>
  level ? (permissions[level] ?? level) : 'Not shared by Google'
const kinds = { domain: 'domain', url_prefix: 'URL prefix', platform: 'platform' }

export type PropertyView = {
  /** "gsc-12". Ids repeat between the two collections. */
  key: string
  id: number
  collection: (typeof propertyCollections)[number]
  name: string
  detail: string
  permission: string
  enabled: boolean
  /** Which connection reads it now, in words. */
  through: string
  working: boolean
}

export type ConnectionView = {
  id: number
  email: string
  kind: GoogleConnection['kind']
  status: GoogleConnection['status']
  /** Set when Google allowed only one of the two. */
  only: 'Search Console' | 'Analytics' | null
  lastError: string | null
  lastCheckedAt: string | null
  lastWorkedAt: string | null
  createdAt: string
  addedBy: string | null
  disconnectedAt: string | null
  disconnectedBy: string | null
  gsc: PropertyView[]
  ga4: PropertyView[]
  /** What a disconnect does to the properties this connection reads now. */
  impact: { stop: number; move: string[]; to: string | null }
}

const nameOf = (user: number | User | null | undefined) =>
  user && typeof user === 'object' ? user.name : null

/** Every connection, ready to show. Holds no secret. */
export async function loadConnections(payload: Payload): Promise<ConnectionView[]> {
  const all = { pagination: false, depth: 0 } as const
  const [connections, gsc, ga4] = await Promise.all([
    payload.find({
      collection: 'google-connections',
      pagination: false,
      depth: 1,
      sort: 'createdAt',
      select: { secret: false },
    }),
    payload.find({ ...all, collection: 'gsc-properties', sort: 'siteUrl' }),
    payload.find({ ...all, collection: 'ga4-properties', sort: 'displayName' }),
  ])
  const working = new Map(
    connections.docs.filter((c) => c.status === 'connected').map((c) => [c.id, c.email]),
  )

  return connections.docs.map((connection) => {
    const { id } = connection
    const impact = { stop: 0, move: [] as string[], to: new Set<string>() }

    const view = (
      property: GscProperty | Ga4Property,
      own: Pick<PropertyView, 'key' | 'collection' | 'name' | 'detail'>,
    ): PropertyView[] => {
      const access = property.access ?? []
      const mine = access.find((entry) => entry.connection === id)
      if (!mine) return []
      const others = access
        .map((entry) => entry.connection as number)
        .filter((other) => other !== id && working.has(other))
      const active = property.activeConnection as number | null
      const enabled = Boolean(property.enabled)

      if (enabled && active === id) {
        if (others.length) {
          impact.move.push(own.name)
          impact.to.add(working.get(others[0])!)
        } else impact.stop++
      }

      let through = 'No working connection'
      if (!enabled) through = 'Not in use'
      else if (active === id) {
        const fallbacks = `, ${others.length} fallback${others.length === 1 ? '' : 's'}`
        through = `This connection${others.length ? fallbacks : ''}`
      } else if (active) through = working.get(active) ?? through

      return [
        {
          ...own,
          id: property.id,
          permission: permissionOf(mine.permissionLevel),
          enabled,
          through,
          working: Boolean(active),
        },
      ]
    }

    const views = {
      gsc: gsc.docs.flatMap((p) =>
        view(p, {
          key: `gsc-${p.id}`,
          collection: 'gsc-properties',
          name: p.siteUrl,
          detail: `GSC, ${kinds[p.propertyType]}`,
        }),
      ),
      ga4: ga4.docs.flatMap((p) =>
        view(p, {
          key: `ga4-${p.id}`,
          collection: 'ga4-properties',
          name: p.displayName,
          detail: `GA4, ${p.propertyId.replace('properties/', '')}`,
        }),
      ),
    }
    const reads = readsFrom(connection.scopes ?? '')
    return {
      id,
      email: connection.email,
      kind: connection.kind,
      status: connection.status,
      only: reads.gsc === reads.ga4 ? null : reads.gsc ? 'Search Console' : 'Analytics',
      lastError: connection.lastError ?? null,
      lastCheckedAt: connection.lastCheckedAt ?? null,
      lastWorkedAt: connection.lastWorkedAt ?? null,
      createdAt: connection.createdAt,
      addedBy: nameOf(connection.addedBy),
      disconnectedAt: connection.disconnectedAt ?? null,
      disconnectedBy: nameOf(connection.disconnectedBy),
      ...views,
      impact: { ...impact, to: impact.to.size === 1 ? [...impact.to][0] : null },
    }
  })
}
