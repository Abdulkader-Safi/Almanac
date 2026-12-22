import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { callGoogle, type Quota } from '@/lib/google/limiter'

vi.mock('node:timers/promises', () => ({
  setTimeout: async (ms: number, _: unknown, { signal }: { signal?: AbortSignal }) => {
    signal?.throwIfAborted()
    await waited(ms)
  },
}))

/** Stands in for the clock: every wait lands here and ends at once. */
let waited: (ms: number) => void | Promise<void>
let waits: number[]
let payload: Payload
const live: Quota = { source: 'gsc', propertyRef: 1 }
const sync: Quota = { ...live, sync: true }
const ok = async () => 'ok'
const usage = async () =>
  (await payload.db.drizzle.execute(sql`select * from quota_usage order by id`)).rows
/** As if `n` calls were made this minute. */
const spend = (n: number) =>
  payload.db.drizzle.execute(sql`update quota_usage set minute_units = ${n}, units = ${n}`)
const refusal = (status: number, reason = '') =>
  Object.assign(new Error('no'), {
    status,
    response: { data: { error: { errors: [{ reason }] } } },
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T07:30:10Z') })
  waits = []
  waited = (ms) => void waits.push(ms)
  await payload.db.drizzle.execute(sql`truncate quota_usage`)
})
afterAll(async () => {
  vi.useRealTimers()
  await payload.destroy()
})

it('counts calls per Pacific day and hour, and what sync used', async () => {
  await Promise.all(Array.from({ length: 8 }, () => callGoogle(payload, live, ok)))
  await callGoogle(payload, sync, ok)
  await callGoogle(payload, { ...live, propertyRef: 2 }, ok)
  vi.setSystemTime(new Date('2026-12-22T08:00:00Z')) // midnight in Los Angeles
  await callGoogle(payload, live, ok)
  const row = { source: 'gsc', property_ref: 1 }
  expect(await usage()).toEqual([
    expect.objectContaining({ ...row, hour: 23, units: 9, sync_units: 1, minute_units: 9 }),
    expect.objectContaining({ property_ref: 2, units: 1 }),
    expect.objectContaining({ ...row, hour: 0, units: 1, sync_units: 0, minute_units: 1 }),
  ])
})

it('lets a live question past sync work that is waiting', async () => {
  await callGoogle(payload, sync, ok)
  await spend(600)
  const order: string[] = []
  let release = () => {}
  const started = new Promise<void>((resolve) => {
    waited = (ms) => {
      waits.push(ms)
      resolve()
      return new Promise((go) => (release = go))
    }
  })
  const queued = callGoogle(payload, sync, async () => order.push('sync'))
  await started
  await callGoogle(payload, live, async () => order.push('live'))
  expect(order).toEqual(['live'])
  expect(waits).toEqual([50_000]) // to the end of the minute
  vi.setSystemTime(new Date('2026-12-22T07:31:00Z'))
  release()
  await queued
  expect(order).toEqual(['live', 'sync'])
})

it('makes a live question wait only when the whole minute is used', async () => {
  await callGoogle(payload, live, ok)
  await spend(1_200)
  waited = () => void vi.setSystemTime(new Date('2026-12-22T07:31:00Z'))
  const call = vi.fn(ok)
  await callGoogle(payload, live, call)
  expect(call).toHaveBeenCalledOnce()
  expect(await usage()).toEqual([expect.objectContaining({ units: 1_201, minute_units: 1 })])
})

it.each([
  [429, ''],
  [403, 'quotaExceeded'],
  [403, 'userRateLimitExceeded'],
  [503, ''],
])('waits longer each time after a %i %s, then carries on', async (status, reason) => {
  const call = vi.fn(ok)
  call.mockRejectedValueOnce(refusal(status, reason)).mockRejectedValueOnce(refusal(status, reason))
  expect(await callGoogle(payload, live, call)).toBe('ok')
  expect(waits).toHaveLength(2)
  expect(waits[0]).toBeGreaterThanOrEqual(1_000)
  expect(waits[1]).toBeGreaterThanOrEqual(2_000)
  expect((await usage())[0].units).toBe(3) // Google counts the refused ones too
})

it('says in plain words that the quota is used up', async () => {
  const call = vi.fn(() => Promise.reject(refusal(429)))
  await expect(callGoogle(payload, live, call)).rejects.toMatchObject({
    name: 'ToolError',
    quota: true,
    message: "Google's Search Console quota for this property is used up, try again in 15 minutes.",
  })
  expect(call).toHaveBeenCalledTimes(3)
  await expect(callGoogle(payload, sync, call)).rejects.toMatchObject({
    name: 'ToolError',
    quota: true,
  })
  expect(call).toHaveBeenCalledTimes(8)
})

it("doesn't repeat a call that can't work", async () => {
  const call = vi.fn(() => Promise.reject(refusal(403, 'forbidden')))
  await expect(callGoogle(payload, live, call)).rejects.toMatchObject({ message: 'no' })
  expect(call).toHaveBeenCalledOnce()
})

it('stops waiting when time is up', async () => {
  await callGoogle(payload, live, ok)
  await spend(1_200)
  const call = vi.fn(ok)
  await expect(callGoogle(payload, live, call, AbortSignal.abort())).rejects.toThrow()
  expect(call).not.toHaveBeenCalled()
})

it('allows 2,000 inspections per property and Pacific day', async () => {
  const inspect: Quota = { source: 'gsc_inspect', propertyRef: 1 }
  await callGoogle(payload, inspect, ok)
  await payload.db.drizzle.execute(sql`update quota_usage set units = 1999, hour = 3`)
  const call = vi.fn(ok)
  const five = Array.from({ length: 5 }, () => callGoogle(payload, inspect, call))
  const results = await Promise.allSettled(five)
  expect(call).toHaveBeenCalledOnce()
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(4)
  await expect(callGoogle(payload, inspect, call)).rejects.toThrow(/after midnight Pacific/)
  vi.setSystemTime(new Date('2026-12-22T08:00:00Z'))
  expect(await callGoogle(payload, inspect, ok)).toBe('ok')
})

const ga4 = { source: 'ga4', propertyRef: 1 } as const
const costs = (consumed: number) => async () => ({
  data: { propertyQuota: { tokensPerDay: { consumed } } },
})

it('stops GA4 sync at half of the daily tokens, and leaves the rest to people', async () => {
  await callGoogle(payload, ga4, costs(150_000)) // what people use doesn't count
  await callGoogle(payload, { ...ga4, sync: true }, costs(99_999))
  await callGoogle(payload, { ...ga4, sync: true }, costs(1))
  const call = vi.fn(costs(1))
  await expect(callGoogle(payload, { ...ga4, sync: true }, call)).rejects.toMatchObject({
    quota: true,
    message: expect.stringContaining('100,000 Google tokens'),
  })
  expect(call).not.toHaveBeenCalled()
  await callGoogle(payload, ga4, call)
  vi.setSystemTime(new Date('2026-12-22T08:00:00Z')) // the next day in Los Angeles
  await callGoogle(payload, { ...ga4, sync: true }, call)
  expect(call).toHaveBeenCalledTimes(2)
})

it('stops asking GA4 well before 10 server errors in an hour', async () => {
  const call = vi.fn(async () => {
    throw refusal(500)
  })
  const ask = (quota: Quota) => callGoogle(payload, quota, call).catch((error) => error)
  for (let n = 0; n < 5; n++) await ask({ ...ga4, sync: true })
  expect(call).toHaveBeenCalledTimes(3)
  for (let n = 0; n < 5; n++) await ask(ga4)
  expect(call).toHaveBeenCalledTimes(6)
  expect(await ask(ga4)).toMatchObject({ quota: true })
  vi.setSystemTime(new Date('2026-12-22T08:30:10Z'))
  await ask(ga4)
  expect(call).toHaveBeenCalledTimes(7)
})
