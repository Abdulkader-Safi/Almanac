import config from '@payload-config'
import { REST_DELETE, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
const password = 'correct horse'
const admin = { email: 'admin@example.com', name: 'Admin', password, role: 'admin' as const }
const member = { email: 'member@example.com', name: 'Member', password, role: 'user' as const }

const handlers = {
  GET: REST_GET(config),
  POST: REST_POST(config),
  PATCH: REST_PATCH(config),
  DELETE: REST_DELETE(config),
}
const call = (method: keyof typeof handlers, path: string, body?: object, token?: string) =>
  handlers[method](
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

describe('user admin', () => {
  let token: string
  let owner: number
  let on: number
  let off: number
  const ga4 = 'ga4-properties'
  const gsc = 'gsc-properties'

  beforeEach(async () => {
    for (const collection of [gsc, ga4] as const) {
      await payload.delete({ collection, where: { id: { exists: true } } })
    }
    owner = (await payload.create({ collection: 'users', data: admin })).id
    token = await tokenFor(admin.email)
    const property = async (siteUrl: string, enabled: boolean) => {
      const data = { siteUrl, propertyType: 'domain', enabled, backfillStatus: 'none' } as const
      return (await payload.create({ collection: gsc, data })).id
    }
    on = await property('sc-domain:on.example', true)
    off = await property('sc-domain:off.example', false)
  })

  const create = async (data: object = {}) => {
    const res = await call('POST', 'users', { ...member, ...data }, token)
    return { status: res.status, body: await res.json() }
  }
  const change = async (id: number, data: object, as = token) => {
    const res = await call('PATCH', `users/${id}?depth=0`, data, as)
    return { status: res.status, body: await res.json() }
  }

  it('assigns properties that are on and refuses the rest', async () => {
    const refused = await create({ gscProperties: [on, off] })
    expect(refused.status).toBe(400)
    expect(refused.body.errors[0].data.errors[0].path).toBe('gscProperties')
    expect((await create({ ga4Properties: [on] })).status).toBe(400) // a GSC id
    expect((await create({ gscProperties: ['nope'] })).status).toBe(400)

    const { status, body } = await create({ gscProperties: [on] })
    expect(status).toBe(201)
    expect(body.doc.createdBy.id ?? body.doc.createdBy).toBe(owner)
    expect((await change(body.doc.id, { gscProperties: [on, off] })).status).toBe(400)
    expect((await change(body.doc.id, { gscProperties: [] })).body.doc.gscProperties).toEqual([])
  })

  it('keeps a property that is turned off after it was assigned', async () => {
    const { id } = (await create({ gscProperties: [on] })).body.doc
    await payload.update({ collection: gsc, id: on, data: { enabled: false } })
    expect((await change(id, { name: 'New name' })).body.doc.gscProperties).toEqual([on])
    expect((await change(id, { gscProperties: [on] })).status).toBe(200)
    expect((await change(id, { gscProperties: [] })).status).toBe(200)
    expect((await change(id, { gscProperties: [on] })).status).toBe(400)
  })

  it('resets a password: the old one fails, the new one works', async () => {
    const { id } = (await create()).body.doc
    const signIn = (secret: string) =>
      payload.login({ collection: 'users', data: { email: member.email, password: secret } })
    expect((await signIn(password)).token).toBeTruthy()
    expect((await change(id, { password: 'tidal-orchard-19-lamp' })).status).toBe(200)
    await expect(signIn(password)).rejects.toThrow()
    expect((await signIn('tidal-orchard-19-lamp')).token).toBeTruthy()
  })

  it('says when an email is taken, whatever its case', async () => {
    await create()
    const { status, body } = await create({ email: 'MEMBER@example.com' })
    expect(status).toBe(400)
    expect(body.errors[0].data.errors[0]).toMatchObject({
      path: 'email',
      message: 'Another account already uses this email.',
    })
  })

  it('writes down when an account was disabled, and nobody can fake it', async () => {
    const { id } = (await create()).body.doc
    const disabled = (await change(id, { disabled: true, disabledAt: '2020-01-01' })).body.doc
    expect(Date.now() - Date.parse(disabled.disabledAt)).toBeLessThan(10_000)
    const again = (await change(id, { name: 'New name', createdBy: id })).body.doc
    expect(again).toMatchObject({ disabledAt: disabled.disabledAt, createdBy: owner })
    expect((await change(id, { disabled: false })).body.doc.disabledAt).toBeNull()
  })

  it('never leaves Almanac without an admin who can sign in', async () => {
    expect((await change(owner, { disabled: true })).status).toBe(400)
    expect((await change(owner, { role: 'user' })).status).toBe(400)
    expect((await call('DELETE', `users/${owner}`, undefined, token)).status).toBe(400)

    const email = 'second@example.com'
    const second = (await create({ email, role: 'admin' })).body.doc.id
    const secondToken = await tokenFor(email)
    const both = await Promise.all([
      change(second, { disabled: true }),
      change(owner, { disabled: true }, secondToken),
    ])
    // The slower one is refused: as the last admin (400), or as already disabled (403).
    const [done, refused] = both.map((res) => res.status).sort()
    expect(done).toBe(200)
    expect([400, 403]).toContain(refused)
    const left = { role: { equals: 'admin' }, disabled: { not_equals: true } } as const
    expect((await payload.count({ collection: 'users', where: left })).totalDocs).toBe(1)
  })

  it('deletes a user', async () => {
    const { id } = (await create({ gscProperties: [on] })).body.doc
    expect((await call('DELETE', `users/${id}`, undefined, token)).status).toBe(200)
    await expect(tokenFor(member.email)).rejects.toThrow()
  })
})
