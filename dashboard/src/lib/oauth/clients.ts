import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'

import type { OauthClient } from '@/payload-types'

import { allow, PER_IP } from '../attempts'
import { fetchPublicJson } from './fetchPublic'

const DAY = 86_400_000

const loopback = (url: URL) =>
  url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

function redirectAllowed(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > 2000 || !URL.canParse(uri)) return false
  const url = new URL(uri)
  if (uri.includes('#') || url.username || url.password) return false
  return url.protocol === 'https:' || loopback(url)
}

/**
 * Exact match. Apps on the user's own computer listen on a port that changes, so a loopback address
 * may differ in its port and nothing else (RFC 8252).
 */
export function redirectMatches(registered: unknown, asked: string) {
  if (!Array.isArray(registered) || !redirectAllowed(asked)) return false
  if (registered.includes(asked)) return true
  const url = new URL(asked)
  const portless = (uri: string) => Object.assign(new URL(uri), { port: '' }).href
  return (
    loopback(url) &&
    registered.some((uri) => loopback(new URL(uri)) && portless(uri) === portless(asked))
  )
}

/** True when every address the app registered is on the user's computer, where any program can claim its name. */
export const onThisComputer = (registered: unknown) =>
  Array.isArray(registered) && registered.every((uri) => loopback(new URL(uri)))

/** Control characters and the ones that flip text direction could disguise a name on the sign-in page. */
const cleanName = (name: unknown) =>
  typeof name === 'string'
    ? name
        .replace(/[\p{Cc}\p{Cf}]/gu, '')
        .trim()
        .slice(0, 100)
    : ''

type Metadata = { client_name?: unknown; redirect_uris?: unknown; [key: string]: unknown }
const isObject = (value: unknown): value is Metadata =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const redirectsOk = (uris: unknown): uris is string[] =>
  Array.isArray(uris) && uris.length > 0 && uris.length <= 20 && uris.every(redirectAllowed)

/** Dynamic client registration (RFC 7591), for public clients only. */
export async function registerClient(payload: Payload, body: unknown) {
  if (!isObject(body)) return { error: 'invalid_client_metadata' as const }
  if (!redirectsOk(body.redirect_uris)) return { error: 'invalid_redirect_uri' as const }
  const client = await payload.create({
    collection: 'oauth-clients',
    data: {
      clientId: randomBytes(32).toString('base64url'),
      registration: 'dcr',
      clientName: cleanName(body.client_name) || 'An AI app',
      redirectUris: body.redirect_uris,
      metadata: body,
    },
  })
  return { client }
}

/** A client ID that is a web address, whose document describes the app (CIMD). */
function isMetadataUrl(id: string) {
  if (id.length > 2000 || !URL.canParse(id)) return false
  const url = new URL(id)
  return (
    url.protocol === 'https:' &&
    url.pathname !== '/' &&
    !url.username &&
    !url.password &&
    !id.includes('#') &&
    url.href === id // no "..", odd escapes or capitals in the host
  )
}

/** The client, or null when it is unknown or its document can't be used. Fetches a document once a day. */
export async function findClient(
  payload: Payload,
  id: string,
  ip = '',
): Promise<OauthClient | null> {
  const load = async () => {
    const where = { clientId: { equals: id } }
    return (await payload.find({ collection: 'oauth-clients', where, limit: 1 })).docs[0] ?? null
  }
  const saved = id ? await load() : null
  if (saved?.registration === 'dcr') return saved
  if (saved?.fetchedAt && Date.now() - Date.parse(saved.fetchedAt) < DAY) return saved
  if (!isMetadataUrl(id) || !allow(`app-document:${ip}`, PER_IP)) return null

  let document: unknown
  try {
    document = await fetchPublicJson(id)
  } catch (error) {
    payload.logger.warn({ client: id, reason: String(error) }, "Couldn't read an AI app's document")
    return null
  }
  if (!isObject(document) || document.client_id !== id) return null
  if (!redirectsOk(document.redirect_uris) || 'client_secret' in document) return null

  const data = {
    clientId: id,
    registration: 'cimd' as const,
    clientName: cleanName(document.client_name) || new URL(id).hostname,
    redirectUris: document.redirect_uris,
    metadata: document,
    fetchedAt: new Date().toISOString(),
  }
  if (saved) return payload.update({ collection: 'oauth-clients', id: saved.id, data })
  try {
    return await payload.create({ collection: 'oauth-clients', data })
  } catch (error) {
    // Two sign-ins for a new app at the same moment: the other one saved it first.
    const other = await load()
    if (other) return other
    throw error
  }
}
