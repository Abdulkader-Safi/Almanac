import type { Where } from 'payload'

import type { User } from '@/payload-types'

export type PropertySource = 'gsc' | 'ga4' | 'umami'

/**
 * The properties an account can ask about: the ones that are on, and for a user only those assigned
 * to them. The MCP tools and the dashboard both use it.
 */
export const canSee = (
  user: Pick<User, 'role' | `${PropertySource}Properties`>,
  source: PropertySource,
): Where => ({
  enabled: { equals: true },
  ...(user.role !== 'admin' && { id: { in: user[`${source}Properties`] ?? [] } }),
})
