import config from '@payload-config'
import { REST_GET } from '@payloadcms/next/routes'
import { OAuth2Client } from 'google-auth-library'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { dataScopes, readsFrom } from '@/lib/google/oauth'
import { decrypt } from '@/lib/secrets'

let payload: Payload
const password = 'correct horse'
const everything = { where: { id: { exists: true } } }

const get = (path: string, cookie = '') =>
  REST_GET(config)(new Request(`http://localhost/api/${path}`, { headers: { cookie } }), {
    params: Promise.resolve({ slug: path.split('?')[0].split('/') }),
  })
const to = (res: Response) => new URL(res.headers.get('location')!)
const session = async (email: string) => {
  const { token } = await payload.login({ collection: 'users', data: { email, password } })
  return `payload-token=${token}`
}
const connections = async () =>
  (await payload.find({ collection: 'google-connections', sort: 'id' })).docs

/** Google's side: which account signs in, and what they allow. */
function google(email: string, refreshToken: string, scopes = dataScopes) {
  vi.spyOn(OAuth2Client.prototype, 'getToken').mockImplementation(async () => ({
    tokens: { access_token: 'access', refresh_token: refreshToken },
    res: null,
  }))
  vi.spyOn(OAuth2Client.prototype, 'getTokenInfo').mockResolvedValue({
    aud: 'client',
    email,
    scopes: ['openid', ...scopes],
    expiry_date: 0,
  })
  // Reads no properties. discover.int.spec.ts covers that part.
  vi.spyOn(OAuth2Client.prototype, 'request').mockResolvedValue({ data: {} } as never)
}

async function start(admin: string) {
  const res = await get('google/connect', admin)
  const state = to(res).searchParams.get('state')!
  return { state, cookie: `${admin}; ${res.headers.get('set-cookie')!.split(';')[0]}` }
}
async function connect(admin: string) {
  const { state, cookie } = await start(admin)
  return to(await get(`google/callback?code=c&state=${state}`, cookie))
}

const wipe = async () => {
  await payload.delete({ collection: 'google-connections', ...everything })
  await payload.delete({ collection: 'users', ...everything })
}

let admin: string
let member: string
beforeAll(async () => {
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'client')
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('ALMANAC_PUBLIC_URL', 'https://almanac.example.com')
  payload = await getPayload({ config })
  await wipe()
  const user = await payload.create({
    collection: 'users',
    data: { email: 'admin@example.com', name: 'Admin', password, role: 'admin' },
  })
  await payload.create({
    collection: 'users',
    data: { email: 'member@example.com', name: 'Member', password, role: 'user' },
    user,
  })
  admin = await session('admin@example.com')
  member = await session('member@example.com')
})
beforeEach(async () => {
  vi.restoreAllMocks()
  await payload.delete({ collection: 'google-connections', ...everything })
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await wipe()
  await payload.destroy()
})

it('asks Google for read-only data and offline access', async () => {
  const res = await get('google/connect', admin)
  const url = to(res)
  expect(url.origin).toBe('https://accounts.google.com')
  expect(url.searchParams.get('scope')).toBe(`openid email ${dataScopes.join(' ')}`)
  expect(dataScopes.every((scope) => scope.endsWith('.readonly'))).toBe(true)
  expect(url.searchParams.get('access_type')).toBe('offline')
  expect(url.searchParams.get('redirect_uri')).toBe(
    'https://almanac.example.com/api/google/callback',
  )
  expect(res.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax; Secure$/)
})

it('is for admins only', async () => {
  google('g@example.com', 'refresh')
  for (const cookie of ['', member]) {
    expect(to(await get('google/connect', cookie)).pathname).toBe('/admin/sign-in')
    const { state, cookie: full } = await start(admin)
    const stateOnly = full.split('; ')[1]
    const res = await get(`google/callback?code=c&state=${state}`, `${cookie}; ${stateOnly}`)
    expect(to(res).pathname).toBe('/admin/sign-in')
  }
  expect(await connections()).toEqual([])
})

it('connects two accounts, and connecting one again updates its row', async () => {
  google('One@example.com', 'refresh-1')
  expect((await connect(admin)).href).toMatch(/\/admin\/connections\/\d+\?connected=0$/)
  google('two@example.com', 'refresh-2')
  await connect(admin)
  google('one@example.com', 'refresh-3')
  await connect(admin)

  const docs = await connections()
  expect(docs.map((doc) => [doc.email, decrypt(doc.secret!), doc.status])).toEqual([
    ['one@example.com', 'refresh-3', 'connected'],
    ['two@example.com', 'refresh-2', 'connected'],
  ])
})

it('saves nothing when the state is wrong, consent is refused or nothing is ticked', async () => {
  google('g@example.com', 'refresh')
  const { state, cookie } = await start(admin)
  const results = [
    await get(`google/callback?code=c&state=${'0'.repeat(64)}`, cookie),
    await get(`google/callback?code=c&state=${state}`, admin), // another browser, no state cookie
    await get(`google/callback?error=access_denied&state=${state}`, cookie),
  ]
  google('g@example.com', 'refresh', [])
  results.push(await get(`google/callback?code=c&state=${state}`, cookie))
  expect(results.map((res) => to(res).search)).toEqual([
    '?error=expired',
    '?error=expired',
    '?error=cancelled',
    '?error=scopes',
  ])
  expect(await connections()).toEqual([])
})

it('connects with one permission, and a reconnect suggests the same account', async () => {
  google('g@example.com', 'refresh', [dataScopes[0]])
  await connect(admin)
  const [saved] = await connections()
  expect(saved.status).toBe('connected')
  expect(readsFrom(saved.scopes!)).toEqual({ gsc: true, ga4: false })
  const again = to(await get('google/connect?email=g@example.com', admin))
  expect(again.searchParams.get('login_hint')).toBe('g@example.com')
})
