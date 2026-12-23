'use server'

import config from '@payload-config'
import { getPayload } from 'payload'

import { requireAdmin } from '@/lib/admin'
import { addDevice, isMyDevice, removeDevices, subscription } from '@/lib/push'

/** Answers whether the first notification went out. */
export async function turnOnNotifications(input: unknown) {
  const { id } = await requireAdmin()
  const parsed = subscription.safeParse(input)
  return parsed.success && addDevice(await getPayload({ config }), id, parsed.data)
}

export async function turnOffNotifications(endpoint: string) {
  const { id } = await requireAdmin()
  await removeDevices({ payload: await getPayload({ config }) }, id, String(endpoint))
}

export async function hasNotifications(endpoint: string) {
  const { id } = await requireAdmin()
  return isMyDevice(await getPayload({ config }), id, String(endpoint))
}
