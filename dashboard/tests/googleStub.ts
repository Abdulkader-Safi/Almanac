import { OAuth2Client } from 'google-auth-library'
import type { Payload } from 'payload'
import { vi } from 'vitest'

import { encrypt } from '@/lib/secrets'

export type Ask = {
  url: string
  startDate: string
  endDate: string
  dimensions: string[]
  type: string
  scope?: string
  rowLimit: number
  startRow: number
  dataState: string
  dimensionFilterGroups?: { filters: object[] }[]
}
export type GoogleRow = {
  keys?: string[]
  clicks: number
  impressions: number
  ctr: number
  position?: number
}

/** Stands in for Google. `answer` gets each request, and what it returns or throws is the reply. */
export function stubGoogle(answer: (ask: Ask) => unknown) {
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'client')
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'client-secret')
  const asked: Ask[] = []
  vi.spyOn(OAuth2Client.prototype, 'request').mockImplementation(async (options) => {
    const body = typeof options.data === 'string' ? JSON.parse(options.data) : (options.data ?? {})
    const ask = { url: String(options.url), ...body } as Ask
    asked.push(ask)
    return { data: await answer(ask) } as never
  })
  return asked
}

export const googleSays = (status: number, message = 'no') =>
  Object.assign(new Error(message), { status })

/** A connected Google account and one property it reads. */
export async function gscProperty(payload: Payload, siteUrl = 'sc-domain:cedar.example') {
  const connection = await addConnection(payload, 'one@example.com')
  const { id } = await payload.create({
    collection: 'gsc-properties',
    data: {
      siteUrl,
      propertyType: 'domain',
      enabled: true,
      backfillStatus: 'none',
      access: [{ connection, permissionLevel: 'siteOwner' }],
      activeConnection: connection,
    },
  })
  return { id, siteUrl, connection }
}
export async function ga4Property(payload: Payload, propertyId = 'properties/123') {
  const connection = await addConnection(payload, 'two@example.com')
  const { id } = await payload.create({
    collection: 'ga4-properties',
    data: {
      propertyId,
      displayName: 'Cedar',
      timeZone: 'Asia/Kuwait',
      currencyCode: 'KWD',
      enabled: true,
      backfillStatus: 'none',
      access: [{ connection }],
      activeConnection: connection,
    },
  })
  return { id, connection }
}
export const addConnection = async (payload: Payload, email: string) =>
  (
    await payload.create({
      collection: 'google-connections',
      data: { kind: 'oauth', email, secret: encrypt(email), scopes: '', status: 'connected' },
    })
  ).id

export async function wipeGoogle(payload: Payload) {
  for (const table of [
    'gsc_rows',
    'ga4_rows',
    'coverage',
    'report_cache',
    'url_inspections',
    'quota_usage',
    'sync_runs',
  ]) {
    await payload.db.drizzle.execute(`truncate ${table}`)
  }
  for (const collection of ['gsc-properties', 'ga4-properties', 'google-connections'] as const) {
    await payload.delete({ collection, where: { id: { exists: true } } })
  }
}
