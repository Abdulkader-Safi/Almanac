import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { sendNotification } from 'web-push'

import { sendAlerts } from '@/lib/alerts'
import {
  addDevice,
  isMyDevice,
  pushKey,
  pushToAdmins,
  removeDevices,
  subscription,
} from '@/lib/push'
import type { User } from '@/payload-types'

vi.mock('web-push', async (original) => ({
  ...(await original<typeof import('web-push')>()),
  sendNotification: vi.fn(),
}))
const send = vi.mocked(sendNotification)

let payload: Payload
let admin: User
let other: User
const password = 'correct horse'
const device = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'key', auth: 'secret' },
})
/** Who got what since the last look. */
const sent = () => {
  const list = send.mock.calls.map(([to, text]) => ({
    to: to.endpoint.split('/').at(-1),
    ...(JSON.parse(String(text)) as { title: string; body: string; url: string }),
  }))
  send.mockClear()
  return list
}
const devices = async () => (await payload.count({ collection: 'push-subscriptions' })).totalDocs

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  send.mockReset()
  send.mockResolvedValue({ statusCode: 201, body: '', headers: {} })
  for (const key of ['alerts', 'push-alerts', 'push-keys']) await payload.kv.delete(key)
  for (const table of ['push_subscriptions', 'google_connections', 'audit_log', 'users']) {
    await payload.db.drizzle.execute(`truncate ${table} restart identity cascade`)
  }
  admin = await payload.create({
    collection: 'users',
    data: { email: 'admin@example.com', name: 'Admin', password, role: 'admin' },
  })
  other = await payload.create({
    collection: 'users',
    data: { email: 'other@example.com', name: 'Other', password, role: 'admin' },
    user: admin,
  })
})
afterAll(() => payload.destroy())

const loseConnection = (email: string) =>
  payload.create({
    collection: 'google-connections',
    data: { kind: 'oauth', email, secret: 'x', scopes: '', status: 'needs_attention' },
  })

it('makes one pair of keys and keeps the private one encrypted', async () => {
  const [a, b] = await Promise.all([pushKey(payload), pushKey(payload)])
  expect(a).toBe(b)
  const saved = await payload.kv.get<{ publicKey: string; privateKey: string }>('push-keys')
  expect(saved!.publicKey).toBe(a)
  await addDevice(payload, admin.id, device('phone'))
  const { privateKey } = send.mock.calls[0][2]!.vapidDetails!
  expect(privateKey).toHaveLength(43)
  expect(saved!.privateKey).not.toContain(privateKey)
})

it('takes only the addresses of real push services', () => {
  const ok = (endpoint: string) => subscription.safeParse({ ...device('x'), endpoint }).success
  expect(ok('https://fcm.googleapis.com/fcm/send/x')).toBe(true)
  expect(ok('https://web.push.apple.com/x')).toBe(true)
  expect(ok('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
  expect(ok('https://wns2-by3p.notify.windows.com/w/x')).toBe(true)
  for (const bad of [
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:5432/x',
    'https://fcm.googleapis.com.example/x',
    'https://evilpush.apple.com.example/x',
    'https://postgres/x',
    'https://127.0.0.1/x',
    'https://someone:secret@fcm.googleapis.com/x',
  ]) {
    expect(ok(bad), bad).toBe(false)
  }
  // Saved the way it was checked, so nothing can read another host from it.
  const tricky = { ...device('x'), endpoint: 'https://127.0.0.1%2epush.apple.com/x' }
  expect(subscription.parse(tricky).endpoint).toBe('https://127.0.0.1.push.apple.com/x')
})

it('tells a new device that it works, and forgets one it cannot reach', async () => {
  expect(await addDevice(payload, admin.id, device('phone'))).toBe(true)
  expect(sent()).toMatchObject([{ to: 'phone', title: 'Notifications are on' }])
  expect(await isMyDevice(payload, admin.id, device('phone').endpoint)).toBe(true)
  expect(await isMyDevice(payload, other.id, device('phone').endpoint)).toBe(false)

  for (const error of [{ statusCode: 410 }, { statusCode: 500 }]) {
    send.mockRejectedValueOnce(error)
    expect(await addDevice(payload, admin.id, device('broken'))).toBe(false)
  }
  expect(await devices()).toBe(1)
})

it('sends each alert once to every admin device, without email', async () => {
  await addDevice(payload, admin.id, device('phone'))
  await addDevice(payload, other.id, device('laptop'))
  sent()
  await loseConnection('shop@example.com')
  await sendAlerts(payload)
  const alerts = sent()
  expect(alerts.map(({ to }) => to).sort()).toEqual(['laptop', 'phone'])
  expect(alerts[0]).toMatchObject({
    title: 'Google connection lost',
    body: 'shop@example.com, 0 properties stopped. Tap to reconnect.',
  })
  expect(alerts[0].url).toMatch(/\/admin\/connections\/\d+$/)
  await sendAlerts(payload)
  expect(sent()).toEqual([])
})

it('tries again when no device answers, and drops one that is gone', async () => {
  await addDevice(payload, admin.id, device('phone'))
  await loseConnection('shop@example.com')
  send.mockRejectedValue({ statusCode: 500 })
  await sendAlerts(payload)
  send.mockReset()
  send.mockResolvedValue({ statusCode: 201, body: '', headers: {} })
  await sendAlerts(payload)
  expect(sent()).toHaveLength(1)

  await loseConnection('team@example.com')
  send.mockRejectedValueOnce({ statusCode: 410 })
  await sendAlerts(payload)
  expect(await devices()).toBe(0)
})

it('cuts a long message, so the push service takes it', async () => {
  await addDevice(payload, admin.id, device('phone'))
  sent()
  await pushToAdmins(payload, { title: '界'.repeat(5000), body: '界'.repeat(5000), url: '/admin' })
  expect(Buffer.byteLength(String(send.mock.calls[0][1]))).toBeLessThan(3000)
})

it('stops for a new password, a disabled account and a lost admin role', async () => {
  const update = (data: Partial<User>) =>
    payload.update({ collection: 'users', id: other.id, data, user: admin })
  const alertsGoTo = async (email: string) => {
    sent()
    await loseConnection(email)
    await sendAlerts(payload)
    return sent().map(({ to }) => to)
  }
  await addDevice(payload, admin.id, device('phone'))

  await addDevice(payload, other.id, device('laptop'))
  await update({ password: 'another horse' })
  expect(await alertsGoTo('a@example.com')).toEqual(['phone'])

  await addDevice(payload, other.id, device('laptop'))
  await update({ role: 'user' })
  expect(await alertsGoTo('b@example.com')).toEqual(['phone'])
  await update({ role: 'admin', disabled: true })
  expect(await alertsGoTo('c@example.com')).toEqual(['phone'])

  await removeDevices({ payload }, admin.id, device('phone').endpoint)
  expect(await alertsGoTo('d@example.com')).toEqual([])
})
