import { analyticsadmin } from 'googleapis/build/src/apis/analyticsadmin'
import { searchconsole } from 'googleapis/build/src/apis/searchconsole'
import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'

import type { Ga4Property, GoogleConnection, GscProperty } from '@/payload-types'

import { lock } from '../lock'
import { decrypt } from '../secrets'
import { googleError } from './errors'
import { oauthClient } from './oauth'

type Auth = NonNullable<ReturnType<typeof oauthClient>>
type Found = { key: string; permissionLevel: string | null; data: Record<string, unknown> }
type Access = NonNullable<GscProperty['access']>

function authFor(connection: GoogleConnection): Auth {
  const auth = oauthClient()
  if (!auth || !connection.secret) throw new Error('This connection has no saved login.')
  auth.setCredentials({ refresh_token: decrypt(connection.secret) })
  return auth
}

async function listGsc(auth: Auth): Promise<Found[]> {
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

async function listGa4(auth: Auth): Promise<Found[]> {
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

/** One property, seen by this connection or no longer seen by it. */
function merge(
  existing: GscProperty | Ga4Property | undefined,
  connection: number,
  found?: Found,
): { access: Access; activeConnection: number | null } {
  const access = (existing?.access ?? []).filter((entry) => entry.connection !== connection)
  if (found) access.push({ connection, permissionLevel: found.permissionLevel })
  const active = existing?.activeConnection as number | null | undefined
  const stillThere = access.some((entry) => entry.connection === active)
  return {
    access,
    activeConnection: stillThere ? active! : ((access[0]?.connection as number) ?? null),
  }
}

const sources = [
  { collection: 'gsc-properties', field: 'siteUrl', api: 'Search Console API', list: listGsc },
  {
    collection: 'ga4-properties',
    field: 'propertyId',
    api: 'Google Analytics Admin API',
    list: listGa4,
  },
] as const

/**
 * Lists what a connection can read and saves it. A property is never deleted: when the connection
 * loses it, only the link goes. If one API fails, its properties stay as they were and the reason
 * goes into `lastError`.
 */
export async function discoverProperties(payload: Payload, connectionId: number) {
  const connection = await payload.findByID({
    collection: 'google-connections',
    id: connectionId,
    depth: 0,
  })
  const auth = authFor(connection)
  const results = await Promise.allSettled(sources.map(({ list }) => list(auth)))

  const req = await createLocalReq({}, payload)
  const errors: string[] = []
  await initTransaction(req)
  try {
    await lock(req, 'properties') // two connections can reach the same property
    for (const [i, { collection, field, api }] of sources.entries()) {
      const result = results[i]
      if (result.status === 'rejected') {
        errors.push(googleError(result.reason, api))
        continue
      }
      const { docs } = await payload.find({ collection, depth: 0, pagination: false, req })
      const byKey = new Map(docs.map((doc) => [(doc as never)[field] as string, doc]))
      const seen = new Set<string>()
      for (const found of result.value) {
        seen.add(found.key)
        const existing = byKey.get(found.key)
        const data = { ...found.data, ...merge(existing, connectionId, found) } as never
        if (existing) await payload.update({ collection, id: existing.id, data, req })
        else await payload.create({ collection, data, req })
      }
      for (const [key, doc] of byKey) {
        const had = doc.access?.some((entry) => entry.connection === connectionId)
        if (had && !seen.has(key)) {
          await payload.update({ collection, id: doc.id, data: merge(doc, connectionId), req })
        }
      }
    }
    await payload.update({
      collection: 'google-connections',
      id: connectionId,
      data: { lastError: errors.join(' ') || null, lastCheckedAt: new Date().toISOString() },
      req,
    })
    await commitTransaction(req)
  } catch (error) {
    await killTransaction(req)
    throw error
  }
  return { errors }
}
