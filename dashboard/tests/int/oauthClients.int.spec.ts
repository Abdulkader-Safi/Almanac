import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { GET as serverMetadata } from '@/app/.well-known/oauth-authorization-server/route'
import { GET as resourceMetadata } from '@/app/.well-known/oauth-protected-resource/[[...path]]/route'
import { POST as register } from '@/app/oauth/register/route'
import { findClient } from '@/lib/oauth/clients'
import { fetchPublicJson } from '@/lib/oauth/fetchPublic'

vi.mock('@/lib/oauth/fetchPublic')
const fetched = vi.mocked(fetchPublicJson)

let payload: Payload
beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  vi.stubEnv('ALMANAC_PUBLIC_URL', 'https://almanac.example')
  fetched.mockReset()
  // Users first: their tokens, left by another test file, hold on to the clients.
  await payload.delete({ collection: 'users', where: { id: { exists: true } } })
  await payload.delete({ collection: 'oauth-clients', where: { id: { exists: true } } })
})
afterAll(() => payload.destroy())

const post = async (body: unknown) => {
  const raw = typeof body === 'string' ? body : JSON.stringify(body)
  const res = await register(new Request('http://localhost/', { method: 'POST', body: raw }))
  return { status: res.status, body: await res.json() }
}

it('publishes where to sign in, on the public address', async () => {
  const server = await serverMetadata().json()
  expect(server).toMatchObject({
    issuer: 'https://almanac.example',
    authorization_endpoint: 'https://almanac.example/oauth/authorize',
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    client_id_metadata_document_supported: true,
  })
  const resource = (path?: string[]) =>
    resourceMetadata(new Request('http://localhost/'), { params: Promise.resolve({ path }) })
  for (const path of [undefined, ['mcp']]) {
    expect(await (await resource(path)).json()).toMatchObject({
      resource: 'https://almanac.example/mcp',
      authorization_servers: ['https://almanac.example'],
    })
  }
  expect((await resource(['other'])).status).toBe(404)
})

describe('registration', () => {
  it('registers a public client', async () => {
    const redirect_uris = ['https://app.example/cb', 'http://localhost:9000/cb']
    const { status, body } = await post({
      client_name: 'Good \u202eapp\n',
      redirect_uris,
      token_endpoint_auth_method: 'client_secret_basic',
    })
    expect(status).toBe(201)
    expect(body).toMatchObject({
      client_name: 'Good app',
      redirect_uris,
      token_endpoint_auth_method: 'none',
    })
    expect(body).not.toHaveProperty('client_secret')
    expect(await findClient(payload, body.client_id)).toMatchObject({ registration: 'dcr' })
    expect((await post({ redirect_uris })).body.client_name).toBe('An AI app')
  })

  it.each([
    [[]],
    [undefined],
    ['https://app.example/cb'],
    [['http://app.example/cb']],
    [['https://app.example/cb#x']],
    [['javascript:alert(1)']],
    [['com.example.app:/cb']],
    [['https://app.example/cb', 5]],
    [Array(21).fill('https://app.example/cb')],
  ])('refuses the redirect addresses %j', async (redirect_uris) => {
    expect(await post({ redirect_uris })).toEqual({
      status: 400,
      body: { error: 'invalid_redirect_uri' },
    })
  })

  it.each(['', 'nope', '[]', 'null', JSON.stringify({ x: 'a'.repeat(70_000) })])(
    'refuses a body that is not a small JSON object',
    async (body) => {
      expect(await post(body)).toEqual({ status: 400, body: { error: 'invalid_client_metadata' } })
    },
  )
})

describe('client ID metadata documents', () => {
  const id = 'https://app.example/client.json'
  const document = { client_id: id, client_name: 'App', redirect_uris: ['https://app.example/cb'] }

  it('reads a document once a day and saves it', async () => {
    fetched.mockResolvedValue(document)
    const first = await findClient(payload, id)
    expect(first).toMatchObject({ clientId: id, clientName: 'App', registration: 'cimd' })
    await findClient(payload, id)
    expect(fetched).toHaveBeenCalledTimes(1)

    const fetchedAt = new Date(Date.now() - 25 * 3_600_000).toISOString()
    await payload.update({ collection: 'oauth-clients', id: first!.id, data: { fetchedAt } })
    fetched.mockResolvedValue({ ...document, client_name: 'New name' })
    expect(await findClient(payload, id)).toMatchObject({ id: first!.id, clientName: 'New name' })

    // A document that is gone ends the app's access to the sign-in page.
    await payload.update({ collection: 'oauth-clients', id: first!.id, data: { fetchedAt } })
    fetched.mockRejectedValue(new Error('Status 404'))
    expect(await findClient(payload, id)).toBeNull()
  })

  it('gives two sign-ins at the same moment one client', async () => {
    fetched.mockResolvedValue(document)
    const both = await Promise.all([findClient(payload, id), findClient(payload, id)])
    expect(both[0]!.id).toBe(both[1]!.id)
  })

  it.each([
    [{ ...document, client_id: 'https://other.example/client.json' }],
    [{ ...document, redirect_uris: [] }],
    [{ ...document, redirect_uris: ['http://app.example/cb'] }],
    [{ ...document, client_secret: 'x' }],
    [[document]],
    [null],
  ])('refuses the document %j', async (answer) => {
    fetched.mockResolvedValue(answer)
    expect(await findClient(payload, id)).toBeNull()
    expect((await payload.count({ collection: 'oauth-clients' })).totalDocs).toBe(0)
  })

  it.each([
    '',
    'unknown',
    'http://app.example/client.json',
    'https://app.example/',
    'https://app.example',
    'https://app.example/a/../client.json',
    'https://APP.example/client.json',
    'https://user:pass@app.example/client.json',
    'https://app.example/client.json#x',
  ])('never fetches %j', async (bad) => {
    expect(await findClient(payload, bad)).toBeNull()
    expect(fetched).not.toHaveBeenCalled()
  })
})
