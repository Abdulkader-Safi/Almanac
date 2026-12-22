import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { checkRequest, grant, hash } from '@/lib/oauth/authorize'
import { onThisComputer } from '@/lib/oauth/clients'

const everything = { where: { id: { exists: true } } }
let payload: Payload
let user: number
const good = {
  client_id: 'app',
  redirect_uri: 'https://app.example/cb?a=1',
  response_type: 'code',
  code_challenge: 'x'.repeat(43),
  code_challenge_method: 'S256',
  resource: 'https://almanac.example/mcp',
  state: 'a&b',
}
const check = (changes: Record<string, string | undefined> = {}) => {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries({ ...good, ...changes })) {
    if (value !== undefined) query.set(name, value)
  }
  return checkRequest(payload, query)
}

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  vi.stubEnv('ALMANAC_PUBLIC_URL', 'https://almanac.example')
  await payload.delete({ collection: 'users', ...everything })
  await payload.delete({ collection: 'oauth-clients', ...everything })
  const data = {
    email: 'a@example.com',
    name: 'A',
    password: 'correct horse',
    role: 'admin',
  } as const
  user = (await payload.create({ collection: 'users', data })).id
  await payload.create({
    collection: 'oauth-clients',
    data: {
      clientId: 'app',
      registration: 'dcr',
      clientName: 'App',
      redirectUris: ['https://app.example/cb?a=1'],
    },
  })
})
afterAll(() => payload.destroy())

it('accepts a good request, also without a resource', async () => {
  expect(await check()).toMatchObject({ redirectUri: good.redirect_uri, state: 'a&b' })
  expect(await check({ resource: undefined })).toMatchObject({ resource: good.resource })
  expect(await check({ resource: `${good.resource}/` })).toMatchObject({ resource: good.resource })
})

it.each([
  { client_id: 'other' },
  { client_id: undefined },
  { redirect_uri: 'https://app.example/cb' },
  { redirect_uri: undefined },
  { response_type: 'token' },
  { code_challenge: undefined },
  { code_challenge: 'short' },
  { code_challenge_method: 'plain' },
  { code_challenge_method: undefined },
  { resource: 'https://other.example/mcp' },
  { resource: '' },
])('refuses %j', async (changes) => expect(await check(changes)).toBeNull())

it('refuses a parameter sent twice', async () => {
  const query = new URLSearchParams(good)
  query.append('redirect_uri', good.redirect_uri)
  expect(await checkRequest(payload, query)).toBeNull()
})

it('grants a one-minute code and stores only its hash', async () => {
  const url = new URL(await grant(payload, (await check())!, user))
  expect(url.href).toMatch(/^https:\/\/app\.example\/cb\?a=1&/)
  expect(url.searchParams.get('state')).toBe('a&b')
  expect(url.searchParams.get('iss')).toBe('https://almanac.example')
  const code = url.searchParams.get('code')!
  const { docs } = await payload.find({ collection: 'oauth-codes', depth: 0 })
  expect(docs).toHaveLength(1)
  expect(docs[0]).toMatchObject({ codeHash: hash(code), user, codeChallenge: good.code_challenge })
  expect(JSON.stringify(docs)).not.toContain(code)
  const left = Date.parse(docs[0].expiresAt) - Date.now()
  expect(left).toBeGreaterThan(50_000)
  expect(left).toBeLessThanOrEqual(60_000)
  const clients = await payload.find({ collection: 'oauth-clients' })
  expect(clients.docs[0].lastUsedAt).toBeTruthy()
})

it('knows an address on this computer', () => {
  expect(onThisComputer('http://localhost:5000/cb')).toBe(true)
  expect(onThisComputer('http://127.0.0.1/cb')).toBe(true)
  expect(onThisComputer('https://app.example/cb')).toBe(false)
})

it(
  'stops guesses at an email nobody has, and at many emails from one address',
  { timeout: 20_000 },
  async () => {
    const login = (email: string, password: string, ip?: string) => {
      const headers = new Headers(ip ? { 'x-forwarded-for': ip } : {})
      const data = { email, password }
      return payload.login({ collection: 'users', data, req: { headers } }).then(
        () => 'in',
        (error: Error) => error.name,
      )
    }
    for (let i = 0; i < 10; i++)
      expect(await login('no@example.com', 'x')).toBe('AuthenticationError')
    expect(await login(' NO@example.com', 'x')).toBe('LockedAuth')

    // A real account opens again at the same moment as one that does not exist.
    for (let i = 0; i < 10; i++)
      expect(await login('a@example.com', 'x')).toBe('AuthenticationError')
    expect(await login('a@example.com', 'correct horse')).toBe('LockedAuth')
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 15 * 60 * 1000 + 1)
    expect(await login('no@example.com', 'x')).toBe('AuthenticationError')
    expect(await login('a@example.com', 'correct horse')).toBe('in')
    later.mockRestore()

    // Signing in properly never uses up the limit.
    for (let i = 0; i < 12; i++)
      expect(await login('a@example.com', 'correct horse', '9.9.9.9')).toBe('in')
    await Promise.all(
      Array.from({ length: 50 }, (_, i) => login(`no${i}@example.com`, 'x', '9.9.9.9')),
    )
    expect(await login('a@example.com', 'correct horse', '9.9.9.9')).toBe('LockedAuth')
    expect(await login('a@example.com', 'correct horse', '8.8.8.8')).toBe('in')
  },
)

it('takes as long for an email nobody has as for a wrong password', async () => {
  const time = async (email: string) => {
    const start = performance.now()
    await payload.login({ collection: 'users', data: { email, password: 'x' } }).catch(() => {})
    return performance.now() - start
  }
  const [real, unknown] = [await time('a@example.com'), await time('timing@example.com')]
  expect(unknown / real).toBeGreaterThan(0.5)
  expect(unknown / real).toBeLessThan(2)
})
