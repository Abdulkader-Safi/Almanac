import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'

import { nextNightly } from '@/jobs/nightly'
import { addDays, dateIn, datesFrom, GSC_TIME_ZONE, lastMonth } from '@/lib/dates'
import { QuotaError, quotaReset } from '@/lib/google/limiter'
import { ga4Report } from '@/lib/planner/ga4'
import { queueBackfill, queueNightly, queueRun } from '@/lib/sync/runs'
import { prepareWorker } from '@/lib/sync/start'
import { months, runDue } from '@/lib/sync/work'
import { tools } from '@/mcp/server'

import {
  addConnection,
  ga4Property,
  googleSays,
  gscProperty,
  stubGoogle,
  wipeGoogle,
  type Ask,
} from '../googleStub'

const payload = await getPayload({ config })
const { drizzle } = payload.db
const DAY = 60_000 * 60 * 24

beforeEach(async () => {
  await wipeGoogle(payload)
  await drizzle.execute('truncate payload_jobs cascade')
  vi.stubEnv('ALMANAC_BACKFILL_MONTHS', '2')
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
afterAll(() => payload.destroy())

/** One row on every day asked about. */
const everyDay = ({ startDate, endDate, dimensions }: Ask) => ({
  rows: datesFrom(startDate, endDate).map((date) => ({
    keys: [date, ...dimensions.slice(1).map((name) => `some ${name}`)],
    clicks: 1,
    impressions: 2,
    ctr: 0.5,
    position: 3,
  })),
})
const keyOf = ({ type, dimensions, startDate }: Ask) => `${type} ${dimensions} ${startDate}`
const runs = async () =>
  (await payload.find({ collection: 'sync-runs', sort: 'id', pagination: false })).docs
const gsc = (id: number) => payload.findByID({ collection: 'gsc-properties', id, depth: 0 })
const start = async (id: number) => queueBackfill({ payload }, await gsc(id))
/** As if its waiting time had passed. */
const wake = () => drizzle.execute(`update sync_runs set wait_until = now() - interval '1 second'`)

it('splits a range into months, the newest first', () => {
  expect(months('2026-01-01', '2026-03-31')).toEqual([
    { from: '2026-03-01', to: '2026-03-31' },
    { from: '2026-02-01', to: '2026-02-28' },
    { from: '2026-01-01', to: '2026-01-31' },
  ])
  expect(months('2026-12-13', '2026-12-22')).toEqual([{ from: '2026-12-13', to: '2026-12-22' }])
})

it('switching a property on backfills every supported dataset, the newest month first', async () => {
  const { id } = await gscProperty(payload)
  const collection = 'gsc-properties'
  await payload.update({ collection, id, data: { enabled: false } })
  await payload.update({ collection, id, data: { enabled: true } })
  expect(await gsc(id)).toMatchObject({ backfillStatus: 'queued', backfillProgress: 0 })

  const asked = stubGoogle(everyDay)
  await runDue(payload, DAY)
  // 36 pairs, less the five that Google refuses, over two months.
  expect(asked).toHaveLength(31 * 2)
  expect(new Set(asked.map(keyOf)).size).toBe(31 * 2)
  const newest = asked[0].startDate
  expect(asked.slice(0, 28).every(({ startDate }) => startDate === newest)).toBe(true)

  const today = dateIn(GSC_TIME_ZONE)
  const property = await gsc(id)
  expect(property).toMatchObject({ backfillStatus: 'done', backfillProgress: 100, lastError: null })
  expect(property.historyTo).toBe(today)
  expect(property.historyFrom! < addDays(today, -55)).toBe(true)
  expect(Date.now() - Date.parse(property.lastSyncAt!)).toBeLessThan(60_000)
  expect((await runs()).at(-1)).toMatchObject({
    kind: 'backfill',
    status: 'done',
    progress: 100,
    googleCalls: 31 * 2,
  })
})

it('goes on after the worker was killed, and repeats no saved month', async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  let answered = 0
  const before = stubGoogle((ask) => {
    // Never answers, and nothing waits for this round any more: that is what a killed worker leaves.
    if (answered >= 20) return new Promise(() => {})
    answered++
    return everyDay(ask)
  })
  void runDue(payload, DAY)
  await vi.waitFor(() => expect(before).toHaveLength(24), 10_000)
  await vi.waitFor(async () => {
    const { rows } = await drizzle.execute(
      `select count(distinct (dataset, date_trunc('month', date))) from coverage`,
    )
    expect(Number(rows[0].count)).toBeGreaterThanOrEqual(20)
    expect((await runs())[0].googleCalls).toBeGreaterThanOrEqual(20)
  }, 10_000)
  const saved = before.slice(0, 20).map(keyOf)
  expect((await runs())[0].status).toBe('running')
  const { progress } = (await runs())[0]
  expect(progress).toBeGreaterThan(0)

  const after = stubGoogle(everyDay)
  await runDue(payload, DAY)
  expect(after.map(keyOf).filter((key) => saved.includes(key))).toEqual([])
  expect((await runs())[0]).toMatchObject({ status: 'done', progress: 100 })
})

it('goes on in the next round when its time is up', async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  const asked = stubGoogle(async (ask) => {
    await new Promise((done) => setTimeout(done, 40))
    return everyDay(ask)
  })
  await runDue(payload, 100)
  const first = asked.length
  expect(first).toBeLessThan(31 * 2)
  expect(await gsc(id)).toMatchObject({ backfillStatus: 'running' })
  await runDue(payload, DAY)
  expect(asked).toHaveLength(31 * 2)
  expect((await runs())[0].status).toBe('done')
})

it('pauses until the next hour when the quota is used up', async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  stubGoogle(() => {
    throw new QuotaError('The quota is used up.')
  })
  await runDue(payload, DAY)
  const [run] = await runs()
  expect(run).toMatchObject({ status: 'paused_quota', error: 'The quota is used up.' })
  const wait = Date.parse(run.waitUntil!)
  expect(wait % 3_600_000).toBe(0)
  expect(wait - Date.now()).toBeLessThanOrEqual(3_600_000)
  expect(wait).toBeGreaterThan(Date.now())
  expect((await gsc(id)).lastError).toBeFalsy()

  const later = stubGoogle(everyDay)
  await runDue(payload, DAY)
  expect(later).toHaveLength(0)
  await wake()
  await runDue(payload, DAY)
  expect((await runs())[0]).toMatchObject({ status: 'done', error: null })
})

it('tries again three times when the network fails, then gives up with the reason', async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  stubGoogle(() => {
    throw new Error('socket hang up')
  })
  const waits: number[] = []
  for (let n = 0; n < 3; n++) {
    await runDue(payload, DAY)
    const [run] = await runs()
    expect(run).toMatchObject({ status: 'queued', attempts: n + 1 })
    waits.push(Math.round((Date.parse(run.waitUntil!) - Date.now()) / 60_000))
    await wake()
  }
  expect(waits).toEqual([1, 2, 4])
  await runDue(payload, DAY)
  const error = "The Search Console API didn't answer. Try again in a few minutes."
  expect((await runs())[0]).toMatchObject({ status: 'failed', error })
  expect(await gsc(id)).toMatchObject({ backfillStatus: 'failed', lastError: error })
})

it("fails at once when trying again can't help", async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  stubGoogle(() => {
    throw googleSays(403)
  })
  await runDue(payload, DAY)
  expect((await runs())[0]).toMatchObject({ status: 'failed', attempts: 0 })
  expect((await gsc(id)).lastError).toContain('refused access')
})

it('stops when the property is switched off halfway', async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  let off: Promise<unknown> | undefined
  const asked = stubGoogle(async (ask) => {
    if (asked.length === 8) {
      off ??= payload.update({ collection: 'gsc-properties', id, data: { enabled: false } })
      await off
    }
    return everyDay(ask)
  })
  await runDue(payload, DAY)
  expect(asked.length).toBeLessThan(20)
  expect((await runs())[0]).toMatchObject({
    status: 'failed',
    error: 'The property was switched off.',
  })
  expect(await gsc(id)).toMatchObject({ enabled: false, backfillStatus: 'none' })
})

it('backfills GA4 in the time zone of the property', async () => {
  const { id } = await ga4Property(payload)
  const property = await payload.findByID({ collection: 'ga4-properties', id, depth: 0 })
  const run = await queueBackfill({ payload }, property)
  expect(run!.dateEnd).toBe(dateIn('Asia/Kuwait'))
  const asked = stubGoogle(() => ({ rows: [] }))
  await runDue(payload, DAY)
  expect(asked).toHaveLength(6 * 2 + 6) // and last month's reports
  expect((await runs())[0].status).toBe('done')
})

it('the worker frees orphaned jobs and starts backfills that never ran', async () => {
  const { id } = await gscProperty(payload)
  const off = await payload.create({
    collection: 'gsc-properties',
    data: {
      siteUrl: 'sc-domain:off.example',
      propertyType: 'domain',
      enabled: false,
      backfillStatus: 'none',
      activeConnection: await addConnection(payload, 'off@example.com'),
    },
  })
  await payload.jobs.queue({ task: 'cleanup', input: {} })
  await drizzle.execute('update payload_jobs set processing = true')
  await prepareWorker(payload)
  await prepareWorker(payload)
  const { rows } = await drizzle.execute('select processing from payload_jobs')
  expect(rows).toEqual([{ processing: false }])
  expect((await runs()).map((run) => run.propertyRef)).toEqual([id])
  expect((await gsc(off.id)).backfillStatus).toBe('none')
})

it('reads the schedule in its own time zone', async () => {
  const at = new Date('2026-12-22T12:00:00Z')
  expect(nextNightly(at).toISOString()).toBe('2026-12-23T00:00:00.000Z') // 03:00 in Kuwait
  vi.stubEnv('ALMANAC_SYNC_TZ', 'Australia/Adelaide')
  expect(nextNightly(at).toISOString()).toBe('2026-12-22T16:30:00.000Z')
  vi.stubEnv('ALMANAC_SYNC_TZ', 'Nowhere/Atall')
  expect(() => nextNightly(at)).toThrow()
})

it("the worker's scheduler queues the nightly sync once, for the right time", async () => {
  vi.stubEnv('ALMANAC_SYNC_TZ', 'Australia/Adelaide')
  await drizzle.execute('delete from payload_jobs_stats')
  await payload.jobs.handleSchedules({ allQueues: true })
  await payload.jobs.handleSchedules({ allQueues: true })
  const where = { taskSlug: { equals: 'nightly' as const } }
  const { docs } = await payload.find({ collection: 'payload-jobs', where })
  expect(docs).toHaveLength(1)
  expect(docs[0].waitUntil).toBe(nextNightly().toISOString())
})

it('the nightly run refetches the last 10 days of every property that is on', async () => {
  const { id } = await gscProperty(payload)
  const today = dateIn(GSC_TIME_ZONE)
  stubGoogle(everyDay)
  await start(id)
  await runDue(payload, DAY)
  const asked = stubGoogle(everyDay)
  await queueNightly(payload)
  await queueNightly(payload) // one that is still waiting is enough
  await runDue(payload, DAY)
  expect(asked).toHaveLength(31)
  expect(asked[0]).toMatchObject({ startDate: addDays(today, -9), endDate: today })
  expect((await runs()).map(({ kind, status }) => [kind, status])).toEqual([
    ['backfill', 'done'],
    ['nightly', 'done'],
  ])
})

it("waits for Google's new day when the day's quota is gone", async () => {
  const { id } = await gscProperty(payload)
  await start(id)
  stubGoogle(() => {
    throw new QuotaError('Used up for today.', quotaReset())
  })
  await runDue(payload, DAY)
  const wait = new Date((await runs())[0].waitUntil!)
  expect(wait.toLocaleTimeString('sv-SE', { timeZone: GSC_TIME_ZONE })).toBe('00:00:00')
  expect(wait.getTime() - Date.now()).toBeLessThanOrEqual(25 * 60 * 60_000)
})

it('a re-sync fetches final dates again', async () => {
  const { id } = await gscProperty(payload)
  const day = addDays(dateIn(GSC_TIME_ZONE), -30)
  stubGoogle(everyDay)
  await start(id)
  await runDue(payload, DAY)
  const asked = stubGoogle((ask) => ({
    rows: everyDay(ask).rows.map((row) => ({ ...row, clicks: 7 })),
  }))
  await queueRun({ payload }, await gsc(id), 'resync', { from: day, to: day })
  await runDue(payload, DAY)
  expect(asked).toHaveLength(31)
  const { rows } = await drizzle.execute(
    `select clicks, count(*)::int from gsc_rows where date = '${day}' group by 1`,
  )
  expect(rows).toEqual([{ clicks: 7, count: 31 }])
})

it('after a sync, queries by page need no call to Google', async () => {
  const { id, siteUrl } = await gscProperty(payload)
  const day = addDays(dateIn(GSC_TIME_ZONE), -30)
  stubGoogle(everyDay)
  await start(id)
  await runDue(payload, DAY)
  const asked = stubGoogle(everyDay)
  const tool = tools.find(({ name }) => name === 'gsc_search_analytics')!
  const input = { site_url: siteUrl, start_date: day, end_date: day, dimensions: ['query', 'page'] }
  const scope = { gscIds: [id], ga4Ids: [], umamiIds: [] }
  const log = { properties: [], source: 'none', googleCalls: 0 }
  const answer = await tool.run(tool.input.parse(input) as never, { payload, scope, log } as never)
  expect(answer).toMatchObject({ rows: [{ query: 'some query', page: 'some page', clicks: 1 }] })
  expect(asked).toHaveLength(0)
})

it('after a sync, sessions by channel last month needs no call to Google', async () => {
  const { id } = await ga4Property(payload)
  const property = await payload.findByID({ collection: 'ga4-properties', id, depth: 0 })
  stubGoogle(({ dimensions, ...ask }) => {
    const { metrics } = ask as unknown as { metrics: { name: string }[] }
    const names = (dimensions as unknown as { name: string }[]).map(({ name }) => name)
    if (names.join() !== 'sessionDefaultChannelGroup') return { rows: [] }
    const row = (channel: string, value: string) => ({
      dimensionValues: [{ value: channel }],
      metricValues: metrics.map(() => ({ value })),
    })
    return {
      dimensionHeaders: names.map((name) => ({ name })),
      rows: [row('Direct', '4'), row('Email', '0'), row('Organic Search', '9')],
      rowCount: 3,
    }
  })
  await queueRun({ payload }, property, 'nightly', { from: '2026-12-13', to: '2026-12-22' })
  await runDue(payload, DAY)
  expect((await runs())[0].status).toBe('done')

  const asked = stubGoogle(() => {
    throw new Error('no call expected')
  })
  const need = { property: id, propertyId: property.propertyId, timeZone: 'Asia/Kuwait' }
  const question = {
    dimensions: ['sessionDefaultChannelGroup'],
    metrics: ['sessions'],
    orders: [{ field: 'sessions', desc: true }],
  }
  const { rows, origin } = await ga4Report(payload, need, question, [lastMonth('2026-12-22')])
  expect(asked).toHaveLength(0)
  expect(origin.source).toBe('history')
  expect(rows).toEqual([
    { sessionDefaultChannelGroup: 'Organic Search', sessions: 9 },
    { sessionDefaultChannelGroup: 'Direct', sessions: 4 },
  ])
})
