import { analyticsadmin } from 'googleapis/build/src/apis/analyticsadmin'
import { searchconsole } from 'googleapis/build/src/apis/searchconsole'
import type { OAuth2Client } from 'google-auth-library'
import type { Payload } from 'payload'

import type { GscProperty } from '@/payload-types'

import { authFor } from './auth'
import { assignConnections, checkConnection, exclusively } from './connections'
import { googleError, loginEnded } from './errors'
import { readsFrom } from './oauth'

type Found = { key: string; permissionLevel: string | null; data: Record<string, unknown> }
type Access = NonNullable<GscProperty['access']>

async function listGsc(auth: OAuth2Client): Promise<Found[]> {
  const { data } = await searchconsole({ version: 'v1', auth }).sites.list()
  return (data.siteEntry ?? []).flatMap(({ siteUrl, permissionLevel }) =>
    // Google lists unverified sites too, but never gives their data.
    !siteUrl || permissionLevel === 'siteUnverifiedUser'
      ? []
      : {
          key: siteUrl,
          permissionLevel: permissionLevel ?? null,
          data: {
            siteUrl,
            propertyType: siteUrl.startsWith('sc-domain:')
              ? 'domain'
              : /^https?:/.test(siteUrl)
                ? 'url_prefix'
                : 'platform',
          },
        },
  )
}

async function listGa4(auth: OAuth2Client): Promise<Found[]> {
  const api = analyticsadmin({ version: 'v1beta', auth })
  const list: { property: string; accountName?: string | null }[] = []
  let pageToken: string | undefined
  do {
    const { data } = await api.accountSummaries.list({ pageSize: 200, pageToken })
    for (const account of data.accountSummaries ?? []) {
      for (const { property } of account.propertySummaries ?? []) {
        if (property) list.push({ property, accountName: account.displayName })
      }
    }
    pageToken = data.nextPageToken || undefined
  } while (pageToken)

  // Summaries leave out the time zone, and every GA4 date depends on it.
  const found: Found[] = []
  for (let i = 0; i < list.length; i += 10) {
    const batch = list.slice(i, i + 10).map(async ({ property, accountName }) => {
      const { data } = await api.properties.get({ name: property })
      return {
        key: property,
        permissionLevel: null, // Google doesn't tell read-only apps the role
        data: {
          propertyId: property,
          displayName: data.displayName ?? property,
          accountName,
          timeZone: data.timeZone,
          currencyCode: data.currencyCode,
        },
      }
    })
    found.push(...(await Promise.all(batch)))
  }
  return found
}

const sources = [
  {
    type: 'gsc',
    collection: 'gsc-properties',
    field: 'siteUrl',
    api: 'Search Console API',
    list: listGsc,
  },
  {
    type: 'ga4',
    collection: 'ga4-properties',
    field: 'propertyId',
    api: 'Google Analytics Admin API',
    list: listGa4,
  },
] as const

/**
 * Lists what a connection can read and saves it. A property is never deleted: when the connection
 * loses it, only the link goes. If one API fails, its properties stay as they were and the reason
 * goes into `lastError`. `added` names the new ones, such as "gsc-12".
 */
export async function discoverProperties(
  payload: Payload,
  connectionId: number,
): Promise<{ errors: string[]; found: number; added: string[] }> {
  const nothing = { found: 0, added: [] }
  const connection = await payload.findByID({
    collection: 'google-connections',
    id: connectionId,
    depth: 0,
  })
  if (!connection.secret) {
    return { ...nothing, errors: ['This account is disconnected. Connect it again.'] }
  }
  let auth: OAuth2Client
  try {
    auth = authFor(connection)
  } catch {
    await checkConnection(payload, connection) // marks it as needing attention
    return { ...nothing, errors: ["Almanac can't read this saved login. Connect it again."] }
  }
  const reads = readsFrom(connection.scopes ?? '')
  const results = await Promise.allSettled(
    sources.map(async ({ type, list }) => (reads[type] ? list(auth) : [])),
  )

  return exclusively(payload, async (req) => {
    const now = await payload.findByID({
      collection: 'google-connections',
      id: connectionId,
      depth: 0,
      req,
    })
    if (now.secret !== connection.secret) return { ...nothing, errors: [] } // disconnected meanwhile

    const errors = new Set<string>()
    const added: string[] = []
    let found = 0
    let ended = false
    for (const [i, { type, collection, field, api }] of sources.entries()) {
      const result = results[i]
      if (result.status === 'rejected') {
        errors.add(googleError(result.reason, api))
        ended ||= loginEnded(result.reason)
        continue
      }
      const { docs } = await payload.find({ collection, depth: 0, pagination: false, req })
      const byKey = new Map(docs.map((doc) => [(doc as never)[field] as string, doc]))
      const others = (access?: Access | null) =>
        (access ?? []).filter((entry) => entry.connection !== connectionId)

      found += result.value.length
      for (const { key, permissionLevel, data } of result.value) {
        const existing = byKey.get(key)
        byKey.delete(key)
        const access = [...others(existing?.access), { connection: connectionId, permissionLevel }]
        const next = { ...data, access } as never
        if (existing) await payload.update({ collection, id: existing.id, data: next, req })
        else {
          const { id } = await payload.create({ collection, data: next, req })
          added.push(`${type}-${id}`)
        }
      }
      // Whatever is left wasn't in Google's list this time.
      for (const { id, access } of byKey.values()) {
        if (others(access).length === (access ?? []).length) continue
        await payload.update({ collection, id, data: { access: others(access) }, req })
      }
    }
    const checkedAt = new Date().toISOString()
    const worked = !ended && errors.size < sources.length
    await payload.update({
      collection: 'google-connections',
      id: connectionId,
      data: {
        // When neither API answered, nothing is known about the login.
        status: ended ? 'needs_attention' : worked ? 'connected' : now.status,
        lastError: [...errors].join(' ') || null,
        lastCheckedAt: checkedAt,
        ...(worked && { lastWorkedAt: checkedAt }),
      },
      req,
    })
    await assignConnections(req)
    return { errors: [...errors], found, added }
  })
}
