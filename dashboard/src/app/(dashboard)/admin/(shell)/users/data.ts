import type { Payload } from 'payload'

import type { Ga4Property, GscProperty, User } from '@/payload-types'

/** The lists on a user, under the names the API uses. */
export type Kind = 'gscProperties' | 'ga4Properties' | 'umamiProperties'
export const titles: Record<Kind, string> = {
  gscProperties: 'GSC properties',
  ga4Properties: 'GA4 properties',
  umamiProperties: 'Umami properties',
}

export type PropertyOption = {
  id: number
  name: string
  detail: string
  /** Off means nobody can ask about it, whoever it is assigned to. */
  on: boolean
  history: string
}
export type Options = Record<Kind, PropertyOption[]>

export const kinds = { domain: 'Domain', url_prefix: 'URL prefix', platform: 'Platform' }

const history = (p: GscProperty | Ga4Property) =>
  p.historyFrom && p.historyTo ? `${p.historyFrom} to ${p.historyTo}` : 'None yet'

export async function loadProperties(payload: Payload): Promise<Options> {
  const all = { pagination: false, depth: 0 } as const
  const [gsc, ga4, umami] = await Promise.all([
    payload.find({ ...all, collection: 'gsc-properties', sort: 'siteUrl' }),
    payload.find({ ...all, collection: 'ga4-properties', sort: 'displayName' }),
    payload.find({ ...all, collection: 'umami-properties', sort: 'name' }),
  ])
  return {
    gscProperties: gsc.docs.map((p) => ({
      id: p.id,
      name: p.siteUrl,
      detail: kinds[p.propertyType],
      on: p.enabled,
      history: history(p),
    })),
    ga4Properties: ga4.docs.map((p) => ({
      id: p.id,
      name: p.displayName,
      detail: p.propertyId.replace('properties/', ''),
      on: p.enabled,
      history: history(p),
    })),
    umamiProperties: umami.docs.map((p) => ({
      id: p.id,
      name: p.name,
      detail: p.domain ?? '',
      on: p.enabled,
      history: 'Live',
    })),
  }
}

/** The ids on a user's list. Needs the user at depth 0. */
export const idsOf = (user: User, kind: Kind) => (user[kind] ?? []) as number[]

export const firstName = (name: string) => name.trim().split(/\s+/)[0]
