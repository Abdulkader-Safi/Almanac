import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { createHash } from 'node:crypto'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { POST as revokeRoute } from '@/app/oauth/revoke/route'
import { POST as tokenRoute } from '@/app/oauth/token/route'
import { checkRequest, grant, hash } from '@/lib/oauth/authorize'
import { appsOf } from '@/lib/oauth/tokens'

const everything = { where: { id: { exists: true } } }
const redirect_uri = 'https://app.example/cb'
const code_verifier = 'v'.repeat(43)
let payload: Payload
let user: number

type Fields = Record<string, string | undefined>
const post = async (route: (req: Request) => Promise<Response>, fields: Fields) => {
  const body = new URLSearchParams()
  for (const [name, value] of Object.entries(fields)) if (value !== undefined) body.set(name, value)
  const res = await route(new Request('http://localhost/', { method: 'POST', body }))
  return { status: res.status, body: await res.json(), res }
}
const signIn = async (client_id = 'app') => {
  const query = new URLSearchParams({
    client_id,
    redirect_uri,
    response_type: 'code',
    code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
    code_challenge_method: 'S256',
  })
  const request = await checkRequest(payload, query)
  return new URL(await grant(payload, request!, user)).searchParams.get('code')!
}
const exchange = (code: string, changes: Fields = {}) =>
  post(tokenRoute, {
    grant_type: 'authorization_code',
    client_id: 'app',
    code,
    code_verifier,
    redirect_uri,
    ...changes,
  })
const refresh = (refresh_token: string, client_id = 'app') =>
  post(tokenRoute, { grant_type: 'refresh_token', client_id, refresh_token })
const tokens = async (client_id = 'app') =>
  (await exchange(await signIn(client_id), { client_id })).body as Record<string, string>
const works = async (token: string) => {
  const where = { tokenHash: { equals: hash(token) } }
  const row = (await payload.find({ collection: 'oauth-tokens', where })).docs[0]
  return Boolean(row && !row.revokedAt && Date.parse(row.expiresAt) > Date.now())
}
const spentLongAgo = () =>
  payload.db.drizzle.execute(
    sql`update oauth_tokens set last_used_at = now() - interval '31 seconds'
        where last_used_at is not null`,
  )
const bad = (error: string) => expect.objectContaining({ status: 400, body: { error } })

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  vi.stubEnv('ALMANAC_PUBLIC_URL', 'https://almanac.example')
  await payload.delete({ collection: 'users', ...everything })
  await payload.delete({ collection: 'oauth-clients', ...everything })
  const data = { email: 'a@example.com', name: 'A', password: 'correct horse' }
  user = (await payload.create({ collection: 'users', data: { ...data, role: 'admin' } })).id
  for (const clientId of ['app', 'other']) {
    const row = { clientId, clientName: clientId, redirectUris: [redirect_uri] }
    await payload.create({ collection: 'oauth-clients', data: { ...row, registration: 'dcr' } })
  }
})
afterAll(() => payload.destroy())

describe('a code', () => {
  it('gives an hour of access and a refresh token, stored as hashes', async () => {
    const { status, body, res } = await exchange(await signIn())
    expect(status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600 })
    const { docs } = await payload.find({ collection: 'oauth-tokens', depth: 0 })
    expect(docs).toHaveLength(2)
    expect(JSON.stringify(docs)).not.toContain(body.access_token)
    expect(JSON.stringify(docs)).not.toContain(body.refresh_token)
    const days = (type: string) =>
      (Date.parse(docs.find((t) => t.type === type)!.expiresAt) - Date.now()) / 86_400_000
    expect(days('access')).toBeCloseTo(1 / 24, 2)
    expect(days('refresh')).toBeCloseTo(30, 1)
  })

  it('works once, and a second use ends what the first one gave', async () => {
    const code = await signIn()
    const { body } = await exchange(code)
    expect(await works(body.access_token)).toBe(true)
    expect(await exchange(code)).toEqual(bad('invalid_grant'))
    expect(await works(body.access_token)).toBe(false)
    expect(await refresh(body.refresh_token)).toEqual(bad('invalid_grant'))
  })

  it('gives tokens to only one of two uses at the same moment', async () => {
    const code = await signIn()
    const both = await Promise.all([exchange(code), exchange(code)])
    expect(both.map((r) => r.status).sort()).toEqual([200, 400])
  })

  it('is refused after a minute, and for a user disabled in between', async () => {
    const old = await signIn()
    await payload.db.drizzle.execute(sql`update oauth_codes set expires_at = now()`)
    expect(await exchange(old)).toEqual(bad('invalid_grant'))
    const code = await signIn()
    await payload.update({ collection: 'users', id: user, data: { disabled: true } })
    expect(await exchange(code)).toEqual(bad('invalid_grant'))
  })

  it('is refused with anything wrong, and still works for the app it belongs to', async () => {
    const code = await signIn()
    for (const changes of [
      { client_id: 'other' },
      { redirect_uri: `${redirect_uri}/` },
      { code_verifier: 'w'.repeat(43) },
      { code: 'made up' },
    ]) {
      expect(await exchange(code, changes)).toEqual(bad('invalid_grant'))
    }
    for (const name of ['client_id', 'code', 'code_verifier', 'redirect_uri', 'grant_type']) {
      expect(await exchange(code, { [name]: undefined })).toEqual(bad('invalid_request'))
    }
    expect(await exchange(code, { grant_type: 'password' })).toEqual(bad('unsupported_grant_type'))
    expect((await exchange(code)).status).toBe(200)
  })
})

describe('a refresh token', () => {
  it('is replaced on every use, and an old one ends the whole chain', async () => {
    const first = await tokens()
    const { status, body: second } = await refresh(first.refresh_token)
    expect(status).toBe(200)
    expect(second.refresh_token).not.toBe(first.refresh_token)
    await spentLongAgo()
    expect(await refresh(first.refresh_token)).toEqual(bad('invalid_grant'))
    for (const token of [first.access_token, second.access_token, second.refresh_token]) {
      expect(await works(token)).toBe(false)
    }
    expect(await refresh(second.refresh_token)).toEqual(bad('invalid_grant'))
  })

  it('sent twice at the same moment keeps the app signed in', async () => {
    const { refresh_token } = await tokens()
    const both = await Promise.all([refresh(refresh_token), refresh(refresh_token)])
    expect(both.map((r) => r.status)).toEqual([200, 200])
    await spentLongAgo()
    for (const { body } of both) expect((await refresh(body.refresh_token)).status).toBe(200)
  })

  it('is refused when expired, for another app, for a disabled user, or as an access token', async () => {
    const { access_token, refresh_token } = await tokens()
    expect(await refresh(refresh_token, 'other')).toEqual(bad('invalid_grant'))
    expect(await refresh(access_token)).toEqual(bad('invalid_grant'))
    await payload.update({ collection: 'users', id: user, data: { disabled: true } })
    expect(await refresh(refresh_token)).toEqual(bad('invalid_grant'))
    await payload.update({ collection: 'users', id: user, data: { disabled: false } })
    await payload.db.drizzle.execute(sql`update oauth_tokens set expires_at = now()`)
    expect(await refresh(refresh_token)).toEqual(bad('invalid_grant'))
  })
})

describe('signing out', () => {
  it('ends one app through revoke, for that app only', async () => {
    const [mine, others] = [await tokens(), await tokens('other')]
    expect(await appsOf(payload, user)).toEqual(['app', 'other'])
    const send = (token: string | undefined, client_id: string) =>
      post(revokeRoute, { token, client_id })
    expect((await send(others.access_token, 'app')).status).toBe(200)
    expect(await works(others.access_token)).toBe(true)
    expect((await send(mine.access_token, 'app')).status).toBe(200)
    expect(await works(mine.refresh_token)).toBe(false)
    expect((await send('made up', 'app')).status).toBe(200)
    expect(await send(undefined, 'app')).toEqual(bad('invalid_request'))
    expect(await appsOf(payload, user)).toEqual(['other'])
  })

  it('ends every app with a new password, when asked', async () => {
    const mine = await tokens()
    const code = await signIn('other')
    const set = async (signOutApps: string) =>
      payload.update({
        collection: 'users',
        id: user,
        data: { password: 'new password' },
        req: await createLocalReq({ req: { query: { signOutApps } } }, payload),
      })
    await set('false')
    expect(await works(mine.access_token)).toBe(true)
    await set('true')
    expect(await works(mine.access_token)).toBe(false)
    expect(await exchange(code, { client_id: 'other' })).toEqual(bad('invalid_grant'))
    expect(await appsOf(payload, user)).toEqual([])
  })
})
