import type { Payload } from 'payload'

import type { UmamiConnection } from '@/payload-types'

import { audit, type Actor } from '../audit'
import { exclusively } from '../google/connections'
import { encrypt } from '../secrets'
import { askUmami, UmamiError } from './client'

const collection = 'umami-connections'
const PAGE = 100
const MAX_PAGES = 50

type Website = { id: string; name: string; domain: string | null }

/** Every website the key can read, also through a team. */
async function websitesOf(connection: Pick<UmamiConnection, 'url' | 'secret'>) {
  const found = new Map<string, Website>()
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, count } = await askUmami<{ data?: Website[]; count?: number }>(
      connection,
      'websites',
      { includeTeams: 'true', page, pageSize: PAGE },
    )
    if (!Array.isArray(data)) {
      throw new UmamiError("The server at this link doesn't answer like Umami.")
    }
    const before = found.size
    for (const one of data) {
      const id = String(one.id)
      found.set(id, { id, name: String(one.name || one.domain || id), domain: one.domain })
    }
    // A page with nothing new ends it too, in case a server ignores `page`.
    if (found.size === before || found.size >= Number(count ?? 0)) break
  }
  return [...found.values()]
}

type Tx = Parameters<Parameters<typeof exclusively>[1]>[0]

/** Adds new websites and renames known ones. One that is gone from Umami stays, with its users. */
async function saveWebsites(req: Tx, connection: number, websites: Website[]) {
  const { payload } = req
  const { docs } = await payload.find({
    collection: 'umami-properties',
    where: { connection: { equals: connection } },
    pagination: false,
    depth: 0,
    req,
  })
  const known = new Map(docs.map((doc) => [doc.websiteId, doc]))
  let added = 0
  for (const { id: websiteId, name, domain } of websites) {
    const old = known.get(websiteId)
    const data = { name, domain }
    if (!old) {
      const all = { ...data, connection, websiteId, enabled: true }
      await payload.create({ collection: 'umami-properties', data: all, req })
      added++
    } else if (old.name !== name || (old.domain ?? null) !== (domain ?? null)) {
      await payload.update({ collection: 'umami-properties', id: old.id, data, req })
    }
  }
  return added
}

/** Tries the key, then saves the server with its websites. A known link gets the new key and name. */
export async function connectUmami(
  payload: Payload,
  { name, url, key }: { name: string; url: string; key: string },
  by: Actor,
) {
  const secret = encrypt(key)
  const websites = await websitesOf({ url, secret })
  return exclusively(payload, async (req) => {
    const data = { name, url, secret, lastError: null, lastCheckedAt: new Date().toISOString() }
    const where = { url: { equals: url } }
    const { docs } = await payload.find({ collection, where, limit: 1, depth: 0, req })
    const { id } = docs[0]
      ? await payload.update({ collection, id: docs[0].id, data, req })
      : await payload.create({ collection, data: { ...data, addedBy: by.id }, req })
    await saveWebsites(req, id, websites)
    const args = { account: `Umami, ${name}` }
    await audit(req, by, { kind: 'admin_action', tool: 'connect_account', args })
    return { id, found: websites.length }
  })
}

/** Looks for new websites, and saves whether the server and its key still work. */
export async function refreshUmami(payload: Payload, connection: UmamiConnection) {
  let websites: Website[] = []
  let error: string | null = null
  try {
    websites = await websitesOf(connection)
  } catch (problem) {
    if (!(problem instanceof Error) || problem.name !== 'UmamiError') throw problem
    error = problem.message
  }
  return exclusively(payload, async (req) => {
    const { id } = connection
    const now = await payload.findByID({ collection, id, depth: 0, disableErrors: true, req })
    if (now?.secret !== connection.secret) return { error: null, added: 0 } // changed meanwhile
    const data = { lastError: error, lastCheckedAt: new Date().toISOString() }
    await payload.update({ collection, id, data, req })
    return { error, added: await saveWebsites(req, id, websites) }
  })
}

/** Hourly, with the check of the Google logins. */
export async function checkUmami(payload: Payload) {
  const { docs } = await payload.find({ collection, depth: 0, pagination: false })
  for (const connection of docs) await refreshUmami(payload, connection)
}

/** Forgets the server, its key and its websites, also on the lists of users. Umami keeps the numbers. */
export const removeUmami = (payload: Payload, connection: UmamiConnection, by: Actor) =>
  exclusively(payload, async (req) => {
    const { id, name } = connection
    const where = { connection: { equals: id } }
    await payload.delete({ collection: 'umami-properties', where, req })
    await payload.delete({ collection, id, req })
    const args = { account: `Umami, ${name}` }
    await audit(req, by, { kind: 'admin_action', tool: 'disconnect_account', args })
  })
