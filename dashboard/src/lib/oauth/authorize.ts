import { createHash, randomBytes } from 'node:crypto'
import type { Payload } from 'payload'

import type { OauthClient } from '@/payload-types'

import { findClient, redirectMatches } from './clients'
import { issuer, mcpUrl } from './metadata'

/** 256 random bits, for codes and tokens. */
export const secret = () => randomBytes(32).toString('base64url')
/** How codes and tokens are stored. They are random, so a plain hash is enough. */
export const hash = (value: string) => createHash('sha256').update(value).digest('hex')

export type AuthorizeRequest = {
  client: OauthClient
  redirectUri: string
  codeChallenge: string
  resource: string
  state: string | null
}

/** The checked request, or null when anything in it is wrong. */
export async function checkRequest(
  payload: Payload,
  query: URLSearchParams,
  ip = '',
): Promise<AuthorizeRequest | null> {
  // A parameter sent twice could mean one thing here and another in the app.
  if (new Set(query.keys()).size !== query.size) return null
  const get = (name: string) => query.get(name) ?? ''

  if (get('response_type') !== 'code' || get('code_challenge_method') !== 'S256') return null
  if (!/^[\w-]{43}$/.test(get('code_challenge'))) return null
  // Older apps leave `resource` out. There is only one thing here to ask for.
  const resource = (query.get('resource') ?? mcpUrl()).replace(/\/$/, '')
  if (resource !== mcpUrl()) return null

  const client = await findClient(payload, get('client_id'), ip)
  if (!client || !redirectMatches(client.redirectUris, get('redirect_uri'))) return null
  return {
    client,
    redirectUri: get('redirect_uri'),
    codeChallenge: get('code_challenge'),
    resource,
    state: query.get('state'),
  }
}

/** Saves a one-minute code for this user and returns the address that hands it to the app. */
export async function grant(payload: Payload, request: AuthorizeRequest, user: number) {
  const { client, redirectUri, codeChallenge, resource, state } = request
  const code = secret()
  await payload.create({
    collection: 'oauth-codes',
    data: {
      codeHash: hash(code),
      client: client.id,
      user,
      redirectUri,
      codeChallenge,
      resource,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
  })
  await payload.update({
    collection: 'oauth-clients',
    id: client.id,
    data: { lastUsedAt: new Date().toISOString() },
  })
  const url = new URL(redirectUri)
  url.searchParams.set('code', code)
  url.searchParams.set('iss', issuer())
  if (state !== null) url.searchParams.set('state', state)
  return url.href
}
