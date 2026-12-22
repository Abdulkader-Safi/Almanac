import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
} from 'payload'

import type { GoogleConnection } from '@/payload-types'

import { lock } from '../lock'
import { encrypt } from '../secrets'
import { authFor } from './auth'
import { loginEnded } from './errors'

const collection = 'google-connections'
export const propertyCollections = ['gsc-properties', 'ga4-properties'] as const

/** Runs one change to connections or their properties at a time. All of it saves, or none. */
export async function exclusively<T>(payload: Payload, work: (req: PayloadRequest) => Promise<T>) {
  const req = await createLocalReq({}, payload)
  await initTransaction(req)
  try {
    await lock(req, 'connections')
    const result = await work(req)
    await commitTransaction(req)
    return result
  } catch (error) {
    await killTransaction(req)
    throw error
  }
}

/**
 * Gives every property a working connection: the one it has, else the next one that can read it,
 * else none. Call it after anything that changes a connection's status or what it can read.
 */
export async function assignConnections(req: PayloadRequest) {
  const { payload } = req
  const { docs } = await payload.find({
    collection,
    where: { status: { equals: 'connected' } },
    depth: 0,
    pagination: false,
    req,
  })
  const working = new Set(docs.map((doc) => doc.id))
  for (const slug of propertyCollections) {
    const properties = await payload.find({ collection: slug, depth: 0, pagination: false, req })
    for (const { id, access, activeConnection } of properties.docs) {
      const usable = (access ?? []).map((a) => a.connection as number).filter((c) => working.has(c))
      const current = (activeConnection as number | null) ?? null
      const next = current && usable.includes(current) ? current : (usable[0] ?? null)
      if (next !== current) {
        await payload.update({ collection: slug, id, data: { activeConnection: next }, req })
      }
    }
  }
}

/** Saves a login that was just checked with Google, or updates it when the account is known. */
export async function saveConnection(
  payload: Payload,
  login: { kind: GoogleConnection['kind']; email: string; secret: string; scopes: string },
  addedBy: number,
) {
  return exclusively(payload, async (req) => {
    const data = {
      ...login,
      secret: encrypt(login.secret),
      status: 'connected' as const,
      lastError: null,
      lastCheckedAt: new Date().toISOString(),
    }
    const where = { email: { equals: login.email } }
    const { docs } = await payload.find({ collection, where, limit: 1, req })
    const { id } = docs[0]
      ? await payload.update({ collection, id: docs[0].id, data, req })
      : await payload.create({ collection, data: { ...data, addedBy }, req })
    return id
  })
}

/** Deletes the saved login. The properties and their history stay. */
export async function disconnect(payload: Payload, id: number) {
  await exclusively(payload, async (req) => {
    const data = { secret: null, status: 'disconnected' as const, lastError: null }
    await payload.update({ collection, id, data, req })
    for (const slug of propertyCollections) {
      const where = { 'access.connection': { equals: id } }
      const { docs } = await payload.find({
        collection: slug,
        where,
        depth: 0,
        pagination: false,
        req,
      })
      for (const doc of docs) {
        const access = doc.access!.filter((entry) => entry.connection !== id)
        await payload.update({ collection: slug, id: doc.id, data: { access }, req })
      }
    }
    await assignConnections(req)
  })
}

/** Asks Google for a new access token, and saves what that says about the login. */
async function checkConnection(payload: Payload, connection: GoogleConnection) {
  let problem: string | null = null
  let auth
  try {
    auth = authFor(connection)
  } catch {
    problem = "Almanac can't read this saved login."
  }
  try {
    await auth?.getAccessToken()
  } catch (error) {
    if (!loginEnded(error)) {
      // Google or the network is down. The login may be fine, so leave it.
      const reason = error instanceof Error ? error.message : 'unknown error'
      payload.logger.warn(`Could not check Google connection ${connection.id}: ${reason}`)
      return
    }
    problem = 'Google ended this login.'
  }

  await exclusively(payload, async (req) => {
    const now = await payload.findByID({ collection, id: connection.id, depth: 0, req })
    if (now.secret !== connection.secret) return // reconnected or disconnected meanwhile
    const recovered = !problem && now.status === 'needs_attention'
    await payload.update({
      collection,
      id: now.id,
      data: {
        status: problem ? 'needs_attention' : 'connected',
        // A healthy login keeps its other notice, such as an API that is turned off.
        ...((problem || recovered) && { lastError: problem }),
        lastCheckedAt: new Date().toISOString(),
      },
      req,
    })
    await assignConnections(req)
  })
}

export async function checkConnections(payload: Payload) {
  const where = { status: { not_equals: 'disconnected' } }
  const { docs } = await payload.find({ collection, where, depth: 0, pagination: false })
  for (const connection of docs) await checkConnection(payload, connection)
}
