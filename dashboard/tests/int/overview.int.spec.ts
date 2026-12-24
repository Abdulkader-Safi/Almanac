import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { loadOverview } from '@/app/(dashboard)/admin/(shell)/overview'
import { lastNights } from '@/jobs/nightly'
import { audit } from '@/lib/audit'
import type { User } from '@/payload-types'

import { wipeGoogle } from '../googleStub'

const payload = await getPayload({ config })
const users = { collection: 'users', where: { id: { exists: true } } } as const
const wipe = async () => {
  await wipeGoogle(payload)
  await payload.delete(users)
  await payload.db.drizzle.execute('truncate audit_log cascade')
}
beforeAll(wipe)
afterAll(async () => {
  await wipe()
  await payload.destroy()
})

const connect = async (email: string, status: 'connected' | 'needs_attention') =>
  (
    await payload.create({
      collection: 'google-connections',
      data: {
        kind: 'oauth',
        email,
        secret: 'none',
        status,
        lastError: status === 'connected' ? null : 'Google ended this login.',
      },
    })
  ).id

it('says what to set up first while nothing is on', async () => {
  expect(await loadOverview(payload, { role: 'admin' } as User)).toMatchObject({
    on: 0,
    connections: [],
    rows: [],
    calls: 0,
  })
})

it('lists what is behind, one line per broken login, and counts the night and the calls', async () => {
  const works = await connect('team@example.com', 'connected')
  const broken = await connect('seo@example.com', 'needs_attention')
  const now = new Date().toISOString()
  const property = async (name: string, reader: number, extra: object) => {
    const { id } = await payload.create({
      collection: 'gsc-properties',
      data: {
        siteUrl: `sc-domain:${name}.example`,
        propertyType: 'domain',
        access: [{ connection: reader, permissionLevel: 'siteOwner' }],
        activeConnection: reader === works ? works : null,
        enabled: true,
        backfillStatus: 'done',
      },
    })
    await payload.delete({ collection: 'sync-runs', where: { propertyRef: { equals: id } } })
    await payload.update({ collection: 'gsc-properties', id, data: extra })
    return id
  }
  const run = (propertyRef: number, extra: object) =>
    payload.create({
      collection: 'sync-runs',
      data: {
        source: 'gsc',
        propertyRef,
        kind: 'nightly',
        status: 'done',
        dateStart: '2026-01-01',
        dateEnd: '2026-01-10',
        progress: 100,
        googleCalls: 1,
        attempts: 0,
        startedAt: now,
        finishedAt: now,
        ...extra,
      },
    })
  const done = { backfillStatus: 'done', lastSyncAt: now }
  await run(await property('fine', works, done), {})
  const beforeLast = new Date(+lastNights()[1] - 1000).toISOString()
  await property('asleep', works, { ...done, lastSyncAt: beforeLast })
  await property('lost-a', broken, { ...done, lastSyncAt: '2026-01-02T00:00:00.000Z' })
  await property('lost-b', broken, { ...done, lastSyncAt: '2026-01-03T00:00:00.000Z' })
  await property('off', works, { enabled: false })
  await property('new', works, { backfillStatus: 'queued' })
  const filling = await property('filling', works, {
    backfillStatus: 'running',
    backfillProgress: 62,
  })
  await run(filling, {
    kind: 'backfill',
    status: 'running',
    progress: 62,
    dateStart: '2025-01-01',
    dateEnd: '2025-10-31',
    finishedAt: null,
  })

  const by = await payload.create({
    collection: 'users',
    data: { email: 'a@example.com', name: 'A', password: 'correct horse', role: 'admin' },
  })
  const call = (tool: string, source: 'history' | 'google' | 'none', outcome: 'ok' | 'denied') =>
    audit({ payload }, by, { kind: 'mcp_call', clientName: 'Claude', tool, source, outcome })
  await call('gsc_search_analytics', 'history', 'ok')
  await call('gsc_search_analytics', 'history', 'ok')
  await call('ga4_run_report', 'google', 'ok')
  await call('gsc_search_analytics', 'none', 'denied')
  await call('whoami', 'history', 'ok') // says nothing about Google

  const data = await loadOverview(payload, { role: 'admin' } as User)
  expect(data).toMatchObject({ on: 6, shown: 7, upToDate: 1, synced: 1, calls: 3, fromHistory: 2 })
  expect(data.latest.map(({ tool }) => tool)).toEqual([
    'whoami',
    'gsc_search_analytics',
    'ga4_run_report',
  ])
  expect(data.rows.map(({ title, detail, state }) => [title, detail, state])).toEqual([
    ['2 properties of seo@example.com', 'Google login ended', 'failed'],
    ['sc-domain:asleep.example', 'No sync last night', 'late'],
    ['sc-domain:filling.example', 'Backfill, 6 of 10 months saved', 'backfilling'],
    ['sc-domain:new.example', "First backfill hasn't started", 'queued'],
  ])
  expect(data.rows[0].lastSyncAt).toBe('2026-01-03T00:00:00.000Z')
})
