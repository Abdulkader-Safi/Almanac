import type { Payload } from 'payload'

import type { OauthClient, User } from '@/payload-types'

import { hash } from './authorize'

export type Scope = {
  user: User
  client: OauthClient
  expiresAt: Date
  /** Properties this user can ask about right now. All of them are on. */
  gscIds: number[]
  ga4Ids: number[]
}

/**
 * Who is asking and what they can see, or null when the token is no good. Every tool call starts
 * here. Nothing is cached, so disabling a user or taking a property away counts from the next call.
 */
export async function resolveScope(payload: Payload, token: string): Promise<Scope | null> {
  const { docs } = await payload.find({
    collection: 'oauth-tokens',
    where: { tokenHash: { equals: hash(token) }, type: { equals: 'access' } },
    depth: 1,
    limit: 1,
  })
  const found = docs[0]
  if (!found || found.revokedAt || Date.parse(found.expiresAt) <= Date.now()) return null
  const { client, user: owner } = found
  if (typeof client !== 'object' || typeof owner !== 'object') return null

  const user = await payload.findByID({
    collection: 'users',
    id: owner.id,
    depth: 0,
    disableErrors: true,
  })
  if (!user || user.disabled) return null

  const visible = async (collection: 'gsc-properties' | 'ga4-properties', assigned: unknown) => {
    const { docs: on } = await payload.find({
      collection,
      where: {
        enabled: { equals: true },
        ...(user.role === 'admin' ? {} : { id: { in: assigned ?? [] } }),
      },
      pagination: false,
      depth: 0,
      select: {},
    })
    return on.map(({ id }) => id)
  }
  const [gscIds, ga4Ids] = await Promise.all([
    visible('gsc-properties', user.gscProperties),
    visible('ga4-properties', user.ga4Properties),
  ])
  return { user, client, expiresAt: new Date(found.expiresAt), gscIds, ga4Ids }
}
