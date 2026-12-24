import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { lastQuestions } from '@/lib/audit'
import { disconnect, saveConnection } from '@/lib/google/connections'
import { passwordLogin } from '@/lib/passwordLogin'
import type { User } from '@/payload-types'

vi.mock('next/headers', () => ({ headers: async () => new Headers() }))

const everything = { where: { id: { exists: true } } }
let payload: Payload
let admin: User
let cedar: number
let pine: number

const wipe = () => payload.db.drizzle.execute(sql`delete from audit_log`)
/** The entries since the last call, oldest first. */
async function entries() {
  const { docs } = await payload.find({
    collection: 'audit-log',
    sort: 'id',
    depth: 0,
    pagination: false,
  })
  await wipe()
  return docs
}
const short = async () =>
  (await entries()).map(({ tool, userEmail, properties, args }) => {
    const { userId: _, ...rest } = (args ?? {}) as Record<string, unknown>
    return [tool, userEmail, properties ?? [], rest]
  })
const lina = { name: 'Lina', email: 'lina@example.com', password: 'correct horse' }
const make = (data = {}) =>
  payload.create({ collection: 'users', data: { ...lina, role: 'user', ...data }, user: admin })
const change = (id: number, data: object, query = {}) =>
  payload.update({ collection: 'users', id, data, req: { user: admin, query } as never })

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  for (const collection of [
    'users',
    'google-connections',
    'gsc-properties',
    'ga4-properties',
  ] as const) {
    await payload.delete({ collection, ...everything })
  }
  await wipe()
  const site = { propertyType: 'domain', enabled: true, backfillStatus: 'none' } as const
  const gsc = { ...site, siteUrl: 'sc-domain:cedar.example' }
  cedar = (await payload.create({ collection: 'gsc-properties', data: gsc })).id
  const shop = { propertyId: 'properties/7', displayName: 'Pine', enabled: true } as const
  const ga4 = { ...shop, backfillStatus: 'none' } as const
  pine = (await payload.create({ collection: 'ga4-properties', data: ga4 })).id
  admin = await payload.create({
    collection: 'users',
    data: { name: 'Safi', email: 'admin@example.com', password: 'correct horse', role: 'admin' },
  })
})
afterAll(() => payload.destroy())

it('logs what an admin does to a user, with no password in any entry', async () => {
  const by = 'admin@example.com'
  const user = lina.email
  expect(await short()).toEqual([['create_user', by, [], { user: by, role: 'admin' }]])

  const { id } = await make({ gscProperties: [cedar] })
  expect(await short()).toEqual([
    ['create_user', by, [], { user, role: 'user' }],
    ['assign_property', by, ['sc-domain:cedar.example'], { user }],
  ])
  await change(id, { gscProperties: [], ga4Properties: [pine] })
  expect(await short()).toEqual([
    ['assign_property', by, ['properties/7'], { user }],
    ['unassign_property', by, ['sc-domain:cedar.example'], { user }],
  ])
  await change(id, { disabled: true })
  await change(id, { disabled: false, role: 'admin' })
  expect(await short()).toEqual([
    ['disable_user', by, [], { user }],
    ['change_role', by, [], { user, role: 'admin' }],
    ['enable_user', by, [], { user }],
  ])
  await change(id, { password: 'new secret words' }, { signOutApps: 'true' })
  const raw = await entries()
  expect(raw.map((entry) => entry.tool)).toEqual(['set_password', 'sign_out_apps'])
  expect(JSON.stringify(raw)).not.toContain('secret words')

  await change(id, { name: 'Lina F', email: 'new@example.com' })
  expect(await short()).toEqual([
    ['edit_user', by, [], { user: 'new@example.com', name: 'Lina F', was: user }],
  ])
  await change(id, { name: 'Lina F' }) // nothing changed
  expect(await entries()).toEqual([])
})

it('logs a property switch, and connecting and disconnecting an account without its key', async () => {
  await wipe()
  const property = { collection: 'gsc-properties', id: cedar, user: admin } as const
  await payload.update({ ...property, data: { enabled: false } })
  await payload.update({ ...property, data: { enabled: true } })
  // Discovery and sync write here too, and nobody did that.
  await payload.update({ collection: 'gsc-properties', id: cedar, data: { enabled: false } })
  const login = { kind: 'oauth', email: 'g@example.com', secret: 'refresh-me', scopes: '' } as const
  const id = await saveConnection(payload, login, admin)
  await disconnect(payload, id, admin)
  const raw = await entries()
  expect(raw.map(({ tool, properties, args }) => [tool, properties ?? args])).toEqual([
    ['disable_property', ['sc-domain:cedar.example']],
    ['enable_property', ['sc-domain:cedar.example']],
    ['connect_account', { account: 'g@example.com', kind: 'oauth' }],
    ['disconnect_account', { account: 'g@example.com', kind: 'oauth' }],
  ])
  expect(JSON.stringify(raw)).not.toContain('refresh-me')
})

it('logs a sign-in with the app it was for, and nothing when it fails', async () => {
  await make()
  await wipe()
  const form = (password: string) => {
    const data = new FormData()
    data.set('email', lina.email)
    data.set('password', password)
    return data
  }
  await passwordLogin(payload, form('wrong'), { app: 'Claude' })
  await passwordLogin(payload, form(lina.password), { app: 'Claude' })
  await passwordLogin(payload, form(lina.password))
  const raw = await entries()
  expect(raw.map(({ kind, userEmail, clientName }) => [kind, userEmail, clientName])).toEqual([
    ['sign_in', lina.email, 'Claude'],
    ['sign_in', lina.email, 'Dashboard'],
  ])
})

it('logs the truth whatever part of the record the request asks back', async () => {
  const by = 'admin@example.com'
  const user = lina.email
  for (const select of [{ name: true }, { disabled: false, email: false, enabled: false }]) {
    const { id } = await make({ gscProperties: [cedar] })
    await wipe()
    const users = { collection: 'users', id, user: admin, select } as never
    await payload.update({ ...(users as object), data: { name: 'Lina' } } as never)
    expect(await short()).toEqual([])
    await payload.update({ ...(users as object), data: { disabled: true } } as never)
    await payload.delete(users)
    const property = { collection: 'gsc-properties', id: cedar, user: admin, select } as object
    await payload.update({ ...property, data: { enabled: false } } as never)
    await payload.update({ ...property, data: { enabled: true } } as never)
    expect(await short()).toEqual([
      ['disable_user', by, [], { user }],
      ['delete_user', by, [], { user }],
      ['disable_property', by, ['sc-domain:cedar.example'], {}],
      ['enable_property', by, ['sc-domain:cedar.example'], {}],
    ])
  }
})

it('logs each user when one request changes several', async () => {
  const { id } = await make()
  const other = await make({ email: 'omar@example.com' })
  await wipe()
  await payload.update({
    collection: 'users',
    where: { id: { in: [id, other.id] } },
    data: { password: 'new secret words' },
    user: admin,
  })
  const raw = await entries()
  expect(raw.map(({ tool, args }) => [tool, (args as { userId: number }).userId]).sort()).toEqual(
    [
      ['set_password', id],
      ['set_password', other.id],
    ].sort(),
  )
})

it('keeps the email after a user is deleted', async () => {
  const { id } = await make({ role: 'admin' })
  const asLina = await payload.findByID({ collection: 'users', id })
  await payload.update({
    collection: 'gsc-properties',
    id: cedar,
    data: { enabled: false },
    user: asLina,
  })
  await payload.delete({ collection: 'users', id, user: asLina }) // their own account
  const kept = (await entries()).filter((entry) => entry.userEmail === lina.email)
  expect(kept.map(({ tool, user }) => [tool, user])).toEqual([
    ['disable_property', null],
    ['delete_user', null],
  ])
})

it('lets nobody write, change or delete an entry', async () => {
  const [entry] = (await payload.find({ collection: 'audit-log' })).docs
  const at = { collection: 'audit-log', id: entry.id } as const
  await expect(payload.update({ ...at, data: { tool: 'x' } })).rejects.toThrow()
  await expect(payload.delete(at)).rejects.toThrow()
  await expect(
    payload.update({ collection: 'audit-log', ...everything, data: { tool: 'x' } }),
  ).rejects.toThrow()
  await expect(payload.delete({ collection: 'audit-log', ...everything })).rejects.toThrow()
  const { id: _, ...copy } = entry
  await expect(
    payload.create({ collection: 'audit-log', data: copy, user: admin, overrideAccess: false }),
  ).rejects.toThrow()
  await expect(
    payload.find({ collection: 'audit-log', user: await make(), overrideAccess: false }),
  ).rejects.toThrow()
})

it('saves the change and its entry together, or neither', async () => {
  const { id } = await make()
  await wipe()
  await payload.db.drizzle.execute(
    sql`alter table audit_log add constraint broken check (tool <> 'disable_user')`,
  )
  try {
    await expect(change(id, { disabled: true })).rejects.toThrow()
  } finally {
    await payload.db.drizzle.execute(sql`alter table audit_log drop constraint broken`)
  }
  expect((await payload.findByID({ collection: 'users', id })).disabled).toBe(false)
})

it('knows when each user last asked something', async () => {
  const { id } = await make()
  const add = (at: string, kind: 'mcp_call' | 'sign_in') =>
    payload.create({
      collection: 'audit-log',
      data: {
        at,
        kind,
        user: id,
        userEmail: lina.email,
        clientName: 'Claude',
        tool: 't',
        source: 'none',
        googleCalls: 0,
        outcome: 'ok',
      },
    })
  await add('2026-12-01T10:00:00.000Z', 'mcp_call')
  await add('2026-12-02T10:00:00.000Z', 'mcp_call')
  await add('2026-12-03T10:00:00.000Z', 'sign_in')
  expect([...(await lastQuestions(payload))]).toEqual([[id, '2026-12-02T10:00:00.000Z']])
  expect((await lastQuestions(payload, admin.id)).size).toBe(0)
})
