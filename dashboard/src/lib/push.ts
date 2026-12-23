import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { z } from 'zod'

import { publicUrl } from './publicUrl'
import { decrypt, encrypt } from './secrets'

export type Push = { title: string; body: string; url: string }
type Keys = { publicKey: string; privateKey: string }

const collection = 'push-subscriptions'

/** The push services of Chrome, Firefox, Safari and Edge. Almanac calls no other address a browser gives. */
const services =
  /^(fcm\.googleapis\.com|([\w-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)|updates\.push\.services\.mozilla\.com)$/
export const subscription = z.object({
  endpoint: z
    .url()
    .max(2000)
    // What is saved and called is the address as it was checked, written out in full.
    .transform((text) => new URL(text).href)
    .refine((href) => {
      const { protocol, hostname, port, username, password } = new URL(href)
      return protocol === 'https:' && !port && !username && !password && services.test(hostname)
    }),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
})
export type Subscription = z.infer<typeof subscription>

/** This install's own keys, made the first time and kept in the database. The private one is encrypted. */
async function keys(payload: Payload): Promise<Keys> {
  const saved = await payload.kv.get<Keys>('push-keys')
  if (saved) return saved
  const { publicKey, privateKey } = generateVAPIDKeys()
  const made = JSON.stringify({ publicKey, privateKey: encrypt(privateKey) })
  // Two pages can open at the same moment. The first one in wins.
  await payload.db.drizzle.execute(sql`
    insert into payload_kv (key, data) values ('push-keys', ${made}::jsonb)
    on conflict (key) do nothing`)
  return (await payload.kv.get<Keys>('push-keys'))!
}

/** What a browser needs to subscribe. */
export const pushKey = async (payload: Payload) => (await keys(payload)).publicKey

/** Sends to one device. False when it should be tried again later. */
async function sendTo(
  payload: Payload,
  device: { endpoint: string; p256dh: string; auth: string },
  push: Push,
) {
  const { endpoint, p256dh, auth } = device
  // Push services refuse more than 4 KB, and an app's name or an error can be any length.
  const text = JSON.stringify({
    ...push,
    title: push.title.slice(0, 100),
    body: push.body.slice(0, 300),
  })
  try {
    const { publicKey, privateKey } = await keys(payload)
    await sendNotification({ endpoint, keys: { p256dh, auth } }, text, {
      vapidDetails: {
        subject: `https://${new URL(publicUrl('/')).host}`,
        publicKey,
        privateKey: decrypt(privateKey),
      },
      TTL: 24 * 60 * 60,
      timeout: 10_000,
    })
    return true
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status === 404 || status === 410) {
      // Turned off in the browser's settings, or the app was removed.
      await payload.delete({ collection, where: { endpoint: { equals: endpoint } } })
      return true
    }
    payload.logger.warn(`Could not send a notification: ${status ?? 'no answer'}`)
    return false
  }
}

/** The devices of everyone who is an admin right now. */
export const pushDevices = async (payload: Payload) =>
  (
    await payload.find({
      collection,
      where: { 'user.role': { equals: 'admin' }, 'user.disabled': { not_equals: true } },
      pagination: false,
      depth: 0,
    })
  ).docs

/** True when at least one device took it, so one broken phone doesn't make the others ring again. */
export async function pushToAdmins(payload: Payload, push: Push) {
  const devices = await pushDevices(payload)
  const sent = await Promise.all(devices.map((device) => sendTo(payload, device, push)))
  return !devices.length || sent.includes(true)
}

/** Remembers a device and sends the first notification. False, and nothing saved, when that fails. */
export async function addDevice(
  payload: Payload,
  user: number,
  { endpoint, keys: { p256dh, auth } }: Subscription,
) {
  await payload.db.upsert({
    collection,
    where: { endpoint: { equals: endpoint } },
    data: { endpoint, p256dh, auth, user },
  })
  const sent = await sendTo(
    payload,
    { endpoint, p256dh, auth },
    {
      title: 'Notifications are on',
      body: 'Almanac tells you here when a sync, a request or a Google connection fails.',
      url: publicUrl('/admin'),
    },
  )
  const where = { endpoint: { equals: endpoint } }
  if (!sent) await payload.delete({ collection, where })
  return sent && (await payload.count({ collection, where })).totalDocs > 0
}

export const isMyDevice = async (payload: Payload, user: number, endpoint: string) =>
  (
    await payload.count({
      collection,
      where: { endpoint: { equals: endpoint }, user: { equals: user } },
    })
  ).totalDocs > 0

/** Without an endpoint: every device of this user. */
export const removeDevices = (
  { payload, req }: { payload: Payload; req?: PayloadRequest },
  user: number | string,
  endpoint?: string,
) =>
  payload.delete({
    collection,
    where: { user: { equals: user }, ...(endpoint && { endpoint: { equals: endpoint } }) },
    req,
  })
