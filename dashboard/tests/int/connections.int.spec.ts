import config from '@payload-config'
import { REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { decrypt, encrypt } from '@/lib/secrets'

let payload: Payload
let token: string
let id: number
const everything = { where: { id: { exists: true } } }

const call = async (handler: typeof REST_GET, method: string, path: string, body?: object) => {
  const res = await handler(config)(
    new Request(`http://localhost/api/${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `JWT ${token}` },
      body: body && JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: path.split('?')[0].split('/') }) },
  )
  return { status: res.status, text: await res.text() }
}

const wipe = async () => {
  await payload.delete({ collection: 'gsc-properties', ...everything })
  await payload.delete({ collection: 'ga4-properties', ...everything })
  await payload.delete({ collection: 'google-connections', ...everything })
  await payload.delete({ collection: 'users', ...everything })
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await wipe()
  const data = { email: 'a@example.com', name: 'A', password: 'correct horse' }
  await payload.create({ collection: 'users', data: { ...data, role: 'admin' } })
  token = (await payload.login({ collection: 'users', data })).token!
  const connection = await payload.create({
    collection: 'google-connections',
    data: {
      kind: 'oauth',
      email: 'g@example.com',
      secret: encrypt('refresh'),
      status: 'connected',
    },
  })
  id = connection.id
  await payload.create({
    collection: 'gsc-properties',
    data: {
      siteUrl: 'sc-domain:example.com',
      propertyType: 'domain',
      access: [{ connection: id, permissionLevel: 'siteOwner' }],
      activeConnection: id,
      enabled: false,
      backfillStatus: 'none',
    },
  })
})
afterAll(async () => {
  await wipe()
  await payload.destroy()
})

it('never returns the secret to an admin, nested or searched for either', async () => {
  for (const path of [`google-connections/${id}`, 'google-connections', 'gsc-properties?depth=2']) {
    const res = await call(REST_GET, 'GET', path)
    expect(res.status, path).toBe(200)
    expect(res.text, path).toContain('g@example.com')
    expect(res.text, path).not.toContain('secret')
  }
  const search = await call(REST_GET, 'GET', 'google-connections?where[secret][exists]=true')
  expect(search.status).not.toBe(200)

  const saved = await payload.findByID({ collection: 'google-connections', id })
  expect(decrypt(saved.secret!)).toBe('refresh')
})

it('takes no writes over REST, and shows nothing without an admin', async () => {
  const data = { kind: 'oauth', email: 'x@example.com', secret: 'plain', status: 'connected' }
  expect((await call(REST_POST, 'POST', 'google-connections', data)).status).toBe(403)
  expect((await call(REST_PATCH, 'PATCH', `google-connections/${id}`, data)).status).toBe(403)
  token = ''
  for (const path of ['google-connections', 'gsc-properties', 'ga4-properties']) {
    expect((await call(REST_GET, 'GET', path)).status, path).toBe(403)
  }
})
