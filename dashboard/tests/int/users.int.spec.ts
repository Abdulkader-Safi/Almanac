import config from '@payload-config'
import { REST_GET, REST_POST } from '@payloadcms/next/routes'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
const password = 'correct horse'
const admin = { email: 'admin@example.com', name: 'Admin', password, role: 'admin' as const }
const member = { email: 'member@example.com', name: 'Member', password, role: 'user' as const }

const call = (method: 'GET' | 'POST', path: string, body?: object, token?: string) =>
  (method === 'GET' ? REST_GET(config) : REST_POST(config))(
    new Request(`http://localhost/api/${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token && { authorization: `JWT ${token}` }),
      },
      body: body && JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: path.split('/') }) },
  )

const canOpenAdmin = async (token: string) => {
  const headers = new Headers({ authorization: `JWT ${token}` })
  return (await payload.auth({ headers })).permissions.canAccessAdmin ?? false
}

const tokenFor = async (email: string) =>
  (await payload.login({ collection: 'users', data: { email, password } })).token!

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  await payload.delete({ collection: 'users', where: { id: { exists: true } } })
})
afterAll(() => payload.destroy())

describe('first admin', () => {
  it('is offered on an empty database only, and always gets the admin role', async () => {
    const first = await call('POST', 'users/first-register', {
      ...admin,
      role: 'user',
      disabled: true,
    })
    expect(first.status).toBe(200)
    const { docs } = await payload.find({ collection: 'users' })
    expect(docs).toMatchObject([{ email: admin.email, role: 'admin', disabled: false }])

    const second = await call('POST', 'users/first-register', { ...member, role: 'admin' })
    expect(second.status).toBe(403)
    expect((await payload.count({ collection: 'users' })).totalDocs).toBe(1)
  })

  it('goes to one of two people who ask at the same moment', async () => {
    const both = await Promise.all(
      [admin, member].map((data) => call('POST', 'users/first-register', data)),
    )
    expect(both.map((res) => res.status).sort()).toEqual([200, 403])
    expect((await payload.count({ collection: 'users' })).totalDocs).toBe(1)
  })

  it('cannot be created through the normal endpoint', async () => {
    expect((await call('POST', 'users', admin)).status).toBe(403)
  })
})

describe('roles', () => {
  beforeEach(async () => {
    const user = await payload.create({ collection: 'users', data: admin })
    await payload.create({ collection: 'users', data: member, user })
  })

  it('lets admins into /admin and keeps users out', async () => {
    expect(await canOpenAdmin(await tokenFor(admin.email))).toBe(true)
    expect(await canOpenAdmin(await tokenFor(member.email))).toBe(false)
  })

  it('refuses a user account at the dashboard login', async () => {
    const res = await call('POST', 'users/login', { email: member.email, password })
    expect(res.status).toBe(403)
    expect(JSON.stringify(await res.json())).toContain('Only admins')
  })

  it('gives users no access to the users API', async () => {
    const token = await tokenFor(member.email)
    expect((await call('GET', 'users', undefined, token)).status).toBe(403)
    expect((await call('POST', 'users', { ...admin, email: 'x@example.com' }, token)).status).toBe(
      403,
    )
  })

  it('blocks a disabled account at sign-in and in a session that is already open', async () => {
    const token = await tokenFor(admin.email)
    await payload.update({
      collection: 'users',
      where: { email: { equals: admin.email } },
      data: { disabled: true },
    })
    expect(await canOpenAdmin(token)).toBe(false)

    const right = await call('POST', 'users/login', { email: admin.email, password })
    expect(right.status).toBe(403)
    expect(JSON.stringify(await right.json())).toContain('This account is disabled')

    const wrong = await call('POST', 'users/login', { email: admin.email, password: 'nope' })
    expect(wrong.status).toBe(401)
  })

  it('has no password reset by email', async () => {
    const res = await call('POST', 'users/forgot-password', { email: admin.email })
    expect(res.status).toBe(403)
  })
})
