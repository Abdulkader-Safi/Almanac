import type { Payload } from 'payload'

import { canSee } from '@/access/canSee'
import type { User } from '@/payload-types'

/** A server without its key. */
export type Connection = {
  id: number
  name: string
  url: string
  lastError: string | null
  lastCheckedAt: string | null
}
export type Row = {
  id: number
  name: string
  domain: string
  enabled: boolean
  /** The name of its server. Empty for a user. */
  server: string
  users: number
}

/** For a user: their own properties, and nothing about the servers or other people. */
export async function loadUmami(payload: Payload, user: User) {
  const admin = user.role === 'admin'
  const all = { pagination: false, depth: 0 } as const
  const [{ docs }, connections, users] = await Promise.all([
    payload.find({
      ...all,
      collection: 'umami-properties',
      where: admin ? {} : canSee(user, 'umami'),
      sort: 'name',
    }),
    admin
      ? payload.find({
          ...all,
          collection: 'umami-connections',
          sort: 'name',
          select: { name: true, url: true, lastError: true, lastCheckedAt: true },
        })
      : { docs: [] },
    admin
      ? payload.find({
          ...all,
          collection: 'users',
          where: { role: { equals: 'user' }, disabled: { not_equals: true } },
        })
      : { docs: [] },
  ])
  const servers = connections.docs.map(
    ({ id, name, url, lastError = null, lastCheckedAt = null }): Connection => ({
      id,
      name,
      url,
      lastError,
      lastCheckedAt,
    }),
  )
  const rows = docs.map(({ id, name, domain, enabled, connection }): Row & { on: number } => ({
    id,
    name,
    domain: domain ?? '',
    enabled,
    on: connection as number,
    server: servers.find((one) => one.id === connection)?.name ?? '',
    users: users.docs.filter((one) => (one.umamiProperties as number[] | null)?.includes(id))
      .length,
  }))
  return {
    servers: servers.map((one) => ({
      ...one,
      properties: rows.filter(({ on }) => on === one.id).length,
    })),
    rows: rows.map(({ on: _, ...row }) => row),
  }
}
