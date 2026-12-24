import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { compare, loadWebsite } from '@/app/(dashboard)/admin/(shell)/umami/[id]/data'
import { umamiEndpoints } from '@/endpoints/umami'
import { addDays, dateIn, midnight } from '@/lib/dates'
import { umamiLink } from '@/lib/umami/client'
import { checkUmami, connectUmami, removeUmami } from '@/lib/umami/connections'
import type { User } from '@/payload-types'

import { ask, closeAll, connect, signIn } from '../mcpClient'
import { startUmami } from '../umamiStub'

const zone = 'Asia/Kuwait'
const today = dateIn(zone)
const everything = { where: { id: { exists: true } } }
type Stub = Awaited<ReturnType<typeof startUmami>>
let payload: Payload
let one: Stub
let two: Stub
let admin: User

const properties = async () =>
  (await payload.find({ collection: 'umami-properties', sort: 'name', depth: 0 })).docs
const add = (stub: Stub, name: string, key = stub.key) =>
  connectUmami(payload, { name, url: stub.link, key }, admin)

beforeAll(async () => {
  payload = await getPayload({ config })
  one = await startUmami({ key: 'k1', websites: [], firstDay: addDays(today, -100) })
  two = await startUmami({
    key: 'k2',
    websites: [{ id: 'cedar', name: 'Cedar', domain: 'cedar.example' }],
    firstDay: addDays(today, -10),
  })
})
beforeEach(async () => {
  one.broken = null
  one.key = 'k1'
  one.websites = [
    { id: 'shop', name: 'Shop', domain: 'shop.example' },
    { id: 'blog', name: 'Blog', domain: 'blog.example' },
  ]
  await payload.delete({ collection: 'umami-properties', ...everything })
  await payload.delete({ collection: 'umami-connections', ...everything })
  await payload.delete({ collection: 'audit-log', ...everything }).catch(() => {}) // can't be deleted
  admin = await signIn(payload, 'umami-token')
})
afterAll(async () => {
  await closeAll()
  await Promise.all([one.stop(), two.stop()])
})

describe('the link', () => {
  it('drops what is not the address', () => {
    expect(umamiLink(' umami.example.com/ ')).toEqual({ url: 'https://umami.example.com' })
    expect(umamiLink('https://a.example/stats/api/?x=1#y')).toEqual({
      url: 'https://a.example/stats',
    })
    expect(umamiLink('https://api.umami.is/v1')).toEqual({ url: 'https://api.umami.is/v1' })
  })
  it('allows http only off the internet', () => {
    expect(umamiLink('http://umami:3000')).toEqual({ url: 'http://umami:3000' })
    expect(umamiLink('http://10.0.0.5:3000')).toEqual({ url: 'http://10.0.0.5:3000' })
    for (const link of [
      'http://umami.example.com',
      'http://8.8.8.8',
      'ftp://a',
      '',
      'https://a:b@c.d',
    ])
      expect(umamiLink(link)).toHaveProperty('error')
  })
})

it('knows when a day starts, also when the clock changes', () => {
  const at = (date: string, tz: string) => new Date(midnight(date, tz)).toISOString()
  expect(at('2026-12-24', zone)).toBe('2026-12-23T21:00:00.000Z')
  expect(at('2026-03-29', 'Europe/Berlin')).toBe('2026-03-28T23:00:00.000Z')
  expect(at('2026-03-30', 'Europe/Berlin')).toBe('2026-03-29T22:00:00.000Z')
  expect(at('2026-11-01', 'America/Los_Angeles')).toBe('2026-11-01T07:00:00.000Z')
  expect(at('2026-11-02', 'America/Los_Angeles')).toBe('2026-11-02T08:00:00.000Z')
})

describe('connecting', () => {
  it('saves several servers, with the key encrypted and never given back', async () => {
    expect(await add(one, 'Agency')).toMatchObject({ found: 2 })
    expect(await add(two, 'Own')).toMatchObject({ found: 1 })
    expect((await properties()).map((p) => [p.name, p.enabled])).toEqual([
      ['Blog', true],
      ['Cedar', true],
      ['Shop', true],
    ])
    const { docs } = await payload.find({ collection: 'umami-connections', sort: 'id' })
    expect(docs[0].secret).not.toContain('k1')
    const asAdmin = { user: { ...admin, collection: 'users' as const }, overrideAccess: false }
    const seen = await payload.find({ collection: 'umami-connections', ...asAdmin })
    expect(seen.docs).toHaveLength(2)
    expect(seen.docs[0].secret).toBeUndefined()
    const log = await payload.find({ collection: 'audit-log', sort: '-id', limit: 2 })
    expect(log.docs[0]).toMatchObject({ tool: 'connect_account', args: { account: 'Umami, Own' } })
    expect(JSON.stringify(log.docs)).not.toMatch(/k1|k2/)
  })

  it('refuses in words, and saves nothing', async () => {
    await expect(add(one, 'A', 'wrong')).rejects.toThrow('Umami refused the API key.')
    one.broken = 'html'
    await expect(add(one, 'A')).rejects.toThrow("doesn't answer like Umami")
    one.broken = 302
    await expect(add(one, 'A')).rejects.toThrow('sends to another address')
    one.broken = 500
    await expect(add(one, 'A')).rejects.toThrow('Umami answered with an error (500).')
    await expect(
      connectUmami(payload, { name: 'A', url: 'http://localhost:1', key: 'k' }, admin),
    ).rejects.toThrow("can't reach")
    expect(await properties()).toEqual([])
  })

  it('reads every page of a long list', async () => {
    one.websites = Array.from({ length: 230 }, (_, i) => ({
      id: `w${i}`,
      name: `W${i}`,
      domain: '',
    }))
    expect(await add(one, 'Big')).toMatchObject({ found: 230 })
    expect(await payload.count({ collection: 'umami-properties' })).toEqual({ totalDocs: 230 })
  })

  it('takes a new key for a known server, and keeps its properties and switches', async () => {
    const { id } = await add(one, 'Agency')
    const [blog] = await properties()
    await payload.update({ collection: 'umami-properties', id: blog.id, data: { enabled: false } })
    one.key = 'k1-new'
    expect(await add(one, 'Renamed')).toMatchObject({ id })
    expect((await properties()).map((p) => [p.id === blog.id, p.enabled])).toEqual([
      [true, false],
      [false, true],
    ])
  })

  it('checks every hour: what broke, what works again, what is new', async () => {
    await add(one, 'Agency')
    await add(two, 'Own')
    const errors = async () =>
      (await payload.find({ collection: 'umami-connections', sort: 'id' })).docs.map(
        (c) => c.lastError ?? null,
      )
    one.key = 'revoked'
    await checkUmami(payload)
    expect(await errors()).toEqual(['Umami refused the API key.', null])
    expect(await properties()).toHaveLength(3)
    one.key = 'k1'
    one.websites = [
      { id: 'shop', name: 'New name', domain: 'shop.example' },
      { id: 'docs', name: 'Docs', domain: 'docs.example' },
    ]
    await checkUmami(payload)
    expect(await errors()).toEqual([null, null])
    expect((await properties()).map((p) => p.name)).toEqual(['Blog', 'Cedar', 'Docs', 'New name'])
  })

  it('takes a removed server off the lists of users', async () => {
    const { id } = await add(one, 'Agency')
    await add(two, 'Own')
    const ids = (await properties()).map((p) => p.id)
    const user = await payload.create({
      collection: 'users',
      data: { name: 'N', email: 'n@example.com', password: 'correct horse', role: 'user' },
      user: { ...admin, collection: 'users' },
    })
    await payload.update({ collection: 'users', id: user.id, data: { umamiProperties: ids } })
    await removeUmami(
      payload,
      await payload.findByID({ collection: 'umami-connections', id, depth: 0 }),
      admin,
    )
    const after = await payload.findByID({ collection: 'users', id: user.id, depth: 0 })
    expect(after.umamiProperties).toEqual([ids[1]]) // Cedar
    expect((await properties()).map((p) => p.name)).toEqual(['Cedar'])
  })

  it('is for admins', async () => {
    const own = umamiEndpoints.filter(({ path }) => /connect|refresh|remove/.test(path))
    expect(own).toHaveLength(3)
    for (const { handler } of own) {
      const answer = await handler({ payload, user: null } as never)
      expect(answer.status).toBe(403)
    }
  })
})

describe('the page', () => {
  it('compares whole periods up to yesterday, and never adds up daily visitors', async () => {
    await add(one, 'Agency')
    const [, shop] = await properties()
    const { online, today: soFar, period } = await loadWebsite(payload, shop, '28')
    expect(online).toBe(3)
    expect(soFar.pageviews).toBe(50)
    expect(period!.range).toEqual({ from: addDays(today, -28), to: addDays(today, -1) })
    expect(period!.compared).toBe(true)
    expect(period!.figures).toMatchObject({ visitors: 28 * 8, visits: 28 * 20 })
    expect(period!.points).toHaveLength(28)
    expect(period!.points.every(({ now }) => now!.visitors === 10)).toBe(true)
    expect(period!.pages.map(({ name }) => name)).toEqual(['/', '/pricing', '/contact'])
    expect(period!.events[0]).toMatchObject({ name: 'signup', change: 0 })
  })

  it('shortens the period for a young website, and compares nothing', async () => {
    await add(two, 'Own')
    const [cedar] = await properties()
    const { period } = await loadWebsite(payload, cedar, '28')
    expect(period).toMatchObject({ length: 10, compared: false, earlier: null })
  })

  it('has weeks in long periods', async () => {
    await add(one, 'Agency')
    const [, shop] = await properties()
    const { period } = await loadWebsite(payload, shop, '182')
    expect(period).toMatchObject({ step: 7, length: 98 })
    expect(period!.points).toHaveLength(14)
    expect(period!.points[0].now!.pageviews).toBe(350)
  })

  it('has every week of a year, though Umami would answer in months', async () => {
    const day = one.firstDay
    one.firstDay = addDays(today, -800)
    await add(one, 'Agency')
    const [, shop] = await properties()
    const { period } = await loadWebsite(payload, shop, '364')
    one.firstDay = day
    expect(period!.points.length).toBeGreaterThan(50)
    expect(period!.points.every(({ now }) => now!.pageviews === 350)).toBe(true)
  })

  it('shows only today before the first full day, and for no visits at all', async () => {
    await add(two, 'Own')
    const [cedar] = await properties()
    const before = two.firstDay
    for (const day of [today, null]) {
      two.firstDay = day
      expect((await loadWebsite(payload, cedar, undefined)).period).toBeNull()
    }
    two.firstDay = before
  })

  it('does not call a name new or gone when the other list was cut off', () => {
    const row = (name: string, visitors: number) => ({ name, visitors, visits: 0, pageviews: 0 })
    const [now, before] = [
      [row('a', 5), row('b', 4)],
      [row('a', 9), row('c', 3)],
    ]
    const changes = (most: number) =>
      compare(now, before, 'visitors', most).map(({ name, change }) => [name, change])
    expect(changes(10)).toEqual([['a', -4], ['b', 4], ['c', -3]]) // prettier-ignore
    expect(changes(2)).toEqual([['a', -4], ['b', 0]]) // prettier-ignore
  })
})

describe('the tools', () => {
  const json = async (name: string, args = {}) => {
    const { isError, text } = await ask(await connect('umami-token'), name, args)
    expect(isError, text).toBe(false)
    return JSON.parse(text)
  }
  beforeEach(async () => {
    await add(one, 'Agency')
    await add(two, 'Own')
  })

  it('lists the websites and gives totals next to the period before', async () => {
    const { umami, note } = await json('list_my_properties')
    expect(umami[0]).toEqual({ website_id: 'blog', name: 'Blog', domain: 'blog.example' })
    expect(note).toBeUndefined()
    const answer = await json('umami_overview', { website_id: 'shop', start_date: '7daysAgo' })
    expect(answer).toMatchObject({
      meta: { source: 'umami' },
      time_zone: zone,
      period: { visitors: 56, visits: 140, views: 350, bounce_rate: 0.25, avg_visit_seconds: 60 },
      before: { to: addDays(today, -8), visitors: 56 },
    })
    const young = await json('umami_overview', { website_id: 'cedar' })
    expect(young.meta.notes).toEqual([
      `This website has numbers in Umami since ${addDays(today, -10)}.`,
    ])
    const { docs } = await payload.find({ collection: 'audit-log', sort: '-id', limit: 1 })
    expect(docs[0]).toMatchObject({ source: 'umami', properties: ['umami/cedar'], googleCalls: 0 })
  })

  it('gives days and rankings in pages, and passes filters on', async () => {
    const days = await json('umami_traffic', { website_id: 'shop', row_limit: 20 })
    expect(days.rows).toHaveLength(20)
    expect(days.rows[0]).toEqual({ day: addDays(today, -28), visitors: 10, views: 50 })
    const more = { website_id: 'shop', row_limit: 20, cursor: days.meta.nextCursor }
    expect((await json('umami_traffic', more)).rows).toHaveLength(8)

    const args = {
      website_id: 'shop',
      dimension: 'path',
      filters: { country: 'KW', referrer: 't.co' },
      row_limit: 2,
    }
    const first = await json('umami_breakdown', args)
    expect(first.rows.map((r: { name: string }) => r.name)).toEqual(['/', '/pricing'])
    expect(one.asked.at(-1)!.searchParams.get('country')).toBe('eq.KW')
    // On its own, Umami would read this as its operator "t".
    expect(one.asked.at(-1)!.searchParams.get('referrer')).toBe('eq.t.co')
    expect(first.rows[0]).toEqual({ name: '/', visitors: 840, visits: 1680, views: 4200 })
    const second = await json('umami_breakdown', { ...args, cursor: first.meta.nextCursor })
    expect(second.rows.map((r: { name: string }) => r.name)).toEqual(['/contact'])
    expect(second.meta.nextCursor).toBeNull()

    const channel = { website_id: 'shop', dimension: 'channel', row_limit: 1 }
    const { rows, meta } = await json('umami_breakdown', channel)
    const rest = await json('umami_breakdown', { ...channel, cursor: meta.nextCursor })
    expect([...rows, ...rest.rows].map((r) => r.name)).toEqual(['organicSearch', 'direct'])
    expect(rest.meta.nextCursor).toBeNull()

    const events = await json('umami_breakdown', { website_id: 'shop', dimension: 'event' })
    expect(events.rows[0]).toEqual({ name: 'signup', count: 56 })
  })

  it('says who is there now, without the visitors themselves', async () => {
    const now = await json('umami_realtime', { website_id: 'shop' })
    expect(now).toMatchObject({ online_now: 3, last_30_minutes: { visitors: 4, views: 9 } })
    expect(now.last_30_minutes.pages[0]).toEqual({ name: '/pricing', count: 6 })
    expect(JSON.stringify(now)).not.toContain('someone')
  })

  it('answers alike for a website that is off, unknown or not theirs, and asks Umami nothing', async () => {
    const [, , shop] = await properties()
    await payload.update({ collection: 'umami-properties', id: shop.id, data: { enabled: false } })
    const app = await connect('umami-token')
    const refused = "This property isn't available to you"
    one.asked.length = 0
    for (const website_id of ['shop', 'never']) {
      const answer = await ask(app, 'umami_overview', { website_id })
      expect(answer).toEqual({ isError: true, text: refused })
    }
    // An admin no more, with one property of their own.
    const [blog] = await properties()
    await payload.update({
      collection: 'users',
      id: admin.id,
      data: { role: 'user', umamiProperties: [blog.id] },
    })
    expect((await json('list_my_properties')).umami.map((p: { name: string }) => p.name)).toEqual([
      'Blog',
    ])
    expect((await ask(app, 'umami_overview', { website_id: 'cedar' })).text).toBe(refused)
    expect(one.asked).toEqual([])
  })

  it('passes a problem on in words, without the link or what Umami said', async () => {
    one.broken = 500
    const { isError, text } = await ask(await connect('umami-token'), 'umami_overview', {
      website_id: 'shop',
    })
    expect({ isError, text }).toEqual({
      isError: true,
      text: 'Umami answered with an error (500).',
    })
  })
})
