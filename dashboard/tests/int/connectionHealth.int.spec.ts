import config from '@payload-config'
import { REST_GET, REST_POST } from '@payloadcms/next/routes'
import { OAuth2Client } from 'google-auth-library'
import { generateKeyPairSync } from 'node:crypto'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { checkConnections } from '@/lib/google/connections'
import { dataScopes } from '@/lib/google/oauth'
import { decrypt, encrypt } from '@/lib/secrets'

import sites from '../fixtures/google/sites.json'

let payload: Payload
let token: string
let one: number
let two: number
let shared: number
/** What Google says when a login asks for an access token. */
let answers: Record<string, Error | null>
const everything = { where: { id: { exists: true } } }
const password = 'correct horse'

const post = (path: string, body: unknown = {}, auth = `JWT ${token}`) =>
  REST_POST(config)(
    new Request(`http://localhost/api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: auth },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: path.split('/') }) },
  )
const get = async (id: number) => payload.findByID({ collection: 'google-connections', id })
const active = async () =>
  (await payload.findByID({ collection: 'gsc-properties', id: shared, depth: 0 })).activeConnection

const wipe = async () => {
  await payload.delete({ collection: 'gsc-properties', ...everything })
  await payload.delete({ collection: 'ga4-properties', ...everything })
  await payload.delete({ collection: 'google-connections', ...everything })
}

beforeAll(async () => {
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'client')
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'client-secret')
  payload = await getPayload({ config })
  await wipe()
  await payload.delete({ collection: 'users', ...everything })
  const data = { email: 'a@example.com', name: 'A', password }
  await payload.create({ collection: 'users', data: { ...data, role: 'admin' } })
  token = (await payload.login({ collection: 'users', data })).token!
  vi.spyOn(OAuth2Client.prototype, 'getAccessToken').mockImplementation(async function (
    this: OAuth2Client & { email?: string },
  ) {
    const problem = answers[this.email ?? this.credentials.refresh_token!]
    if (problem) throw problem
    return { token: 'access' }
  })
  vi.spyOn(OAuth2Client.prototype, 'request').mockImplementation(
    async ({ url }) => ({ data: String(url).includes('/sites') ? sites : {} }) as never,
  )
})
beforeEach(async () => {
  await wipe()
  answers = {}
  const add = async (email: string, refresh: string) =>
    (
      await payload.create({
        collection: 'google-connections',
        data: {
          kind: 'oauth',
          email,
          secret: encrypt(refresh),
          status: 'connected',
          scopes: dataScopes.join(' '),
        },
      })
    ).id
  one = await add('one@example.com', 'r1')
  two = await add('two@example.com', 'r2')
  shared = (
    await payload.create({
      collection: 'gsc-properties',
      data: {
        siteUrl: 'sc-domain:shared.com',
        propertyType: 'domain',
        enabled: true,
        access: [{ connection: one }, { connection: two }],
        activeConnection: one,
        backfillStatus: 'done',
      },
    })
  ).id
})
afterAll(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await wipe()
  await payload.delete({ collection: 'users', ...everything })
  await payload.destroy()
})

it('a revoked login needs attention, and its property moves on, then back to work', async () => {
  answers.r1 = new Error('invalid_grant')
  await checkConnections(payload)
  expect(await get(one)).toMatchObject({
    status: 'needs_attention',
    lastError: 'Google ended this login.',
  })
  expect((await get(two)).status).toBe('connected')
  expect(await active()).toBe(two)

  answers.r2 = new Error('invalid_grant')
  await checkConnections(payload)
  expect(await active()).toBeNull()

  answers.r1 = null
  await checkConnections(payload)
  expect(await get(one)).toMatchObject({ status: 'connected', lastError: null })
  expect(await active()).toBe(one)
})

it('a saved login that cannot be read needs attention, and a refresh says so', async () => {
  const data = { secret: 'not encrypted with this key' }
  await payload.update({ collection: 'google-connections', id: one, data })
  const refresh = await (await post(`google-connections/${one}/refresh-properties`)).json()
  expect(refresh.errors).toEqual(["Almanac can't read this saved login. Connect it again."])
  await checkConnections(payload)
  expect((await get(one)).status).toBe('needs_attention')
  expect(await active()).toBe(two)
})

it('a network problem changes nothing', async () => {
  answers.r1 = new Error('getaddrinfo ENOTFOUND oauth2.googleapis.com')
  await checkConnections(payload)
  expect((await get(one)).status).toBe('connected')
  expect(await active()).toBe(one)
})

it('the hourly job runs the check', async () => {
  answers.r1 = new Error('invalid_grant')
  await payload.jobs.queue({ task: 'check-connections', input: {} })
  await payload.jobs.run()
  expect((await get(one)).status).toBe('needs_attention')
})

it('disconnect deletes the login, keeps the property and is never checked again', async () => {
  expect((await post(`google-connections/${one}/disconnect`, {}, '')).status).toBe(403)
  expect((await post(`google-connections/${one}/disconnect`)).status).toBe(200)
  expect(await get(one)).toMatchObject({
    status: 'disconnected',
    secret: null,
    disconnectedBy: { email: 'a@example.com' },
  })
  expect(await active()).toBe(two)
  await post(`google-connections/${two}/disconnect`)
  expect(await active()).toBeNull()

  vi.mocked(OAuth2Client.prototype.getAccessToken).mockClear()
  await checkConnections(payload)
  expect(OAuth2Client.prototype.getAccessToken).not.toHaveBeenCalled()
  const refresh = await (await post(`google-connections/${one}/refresh-properties`)).json()
  expect(refresh.errors).toEqual(['This account is disconnected. Connect it again.'])
  const property = await payload.findByID({ collection: 'gsc-properties', id: shared })
  expect(property).toMatchObject({ enabled: true, backfillStatus: 'done' })
  expect(property.access).toHaveLength(2) // the page still says which account read it
})

it('a service account key is checked with Google, saved encrypted and lists its properties', async () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  const email = 'reader@project.iam.gserviceaccount.com'
  const key = {
    type: 'service_account',
    client_email: email,
    private_key: privateKey,
    private_key_id: 'k1',
    token_uri: 'https://evil.example.com',
  }
  const path = 'google-connections/service-account'
  expect((await post(path, key, '')).status).toBe(403)
  for (const bad of [
    'not json',
    { ...key, type: 'authorized_user' },
    { ...key, private_key: '' },
  ]) {
    expect((await post(path, bad)).status).toBe(400)
  }
  answers[email] = new Error('invalid_grant: account not found')
  const refused = await post(path, key)
  expect([refused.status, (await refused.json()).error]).toEqual([
    400,
    expect.stringContaining('Google refused this key'),
  ])
  expect((await payload.count({ collection: 'google-connections' })).totalDocs).toBe(2)

  answers[email] = null
  const added = await (await post(path, key)).json()
  expect(added.errors).toEqual([])
  const saved = await get(added.id)
  expect(saved).toMatchObject({ kind: 'service_account', email, status: 'connected' })
  expect(saved.secret).not.toContain('PRIVATE KEY')
  expect(JSON.parse(decrypt(saved.secret!))).toEqual({
    client_email: email,
    private_key: privateKey,
    private_key_id: 'k1',
  })
  const where = { 'access.connection': { equals: added.id } }
  expect((await payload.count({ collection: 'gsc-properties', where })).totalDocs).toBe(2)

  const list = await REST_GET(config)(
    new Request('http://localhost/api/google-connections', {
      headers: { authorization: `JWT ${token}` },
    }),
    { params: Promise.resolve({ slug: ['google-connections'] }) },
  )
  expect(await list.text()).not.toContain('secret')
})
