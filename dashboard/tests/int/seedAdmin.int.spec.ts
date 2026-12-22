import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { seedAdmin } from '@/lib/seedAdmin'

let payload: Payload
const env = (email: string, password: string) => {
  vi.stubEnv('ALMANAC_ADMIN_EMAIL', email)
  vi.stubEnv('ALMANAC_ADMIN_PASSWORD', password)
}
const count = async () => (await payload.count({ collection: 'users' })).totalDocs

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  await payload.delete({ collection: 'users', where: { id: { exists: true } } })
})
afterEach(() => vi.unstubAllEnvs())
afterAll(() => payload.destroy())

it('creates an admin who can sign in, once', async () => {
  env('first@example.com', 'correct horse')
  await seedAdmin(payload)
  const data = { email: 'first@example.com', password: 'correct horse' }
  expect((await payload.login({ collection: 'users', data })).user).toMatchObject({ role: 'admin' })

  env('second@example.com', 'another one')
  await seedAdmin(payload)
  expect(await count()).toBe(1)
})

it('does nothing when neither is set, and stops when only one is', async () => {
  env('', '')
  await seedAdmin(payload)
  expect(await count()).toBe(0)

  env('first@example.com', '')
  await expect(seedAdmin(payload)).rejects.toThrow('ALMANAC_ADMIN_PASSWORD')
  expect(await count()).toBe(0)
})
