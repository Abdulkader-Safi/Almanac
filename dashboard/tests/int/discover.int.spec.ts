import config from '@payload-config'
import { REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import { OAuth2Client } from 'google-auth-library'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { discoverProperties } from '@/lib/google/discover'
import { dataScopes } from '@/lib/google/oauth'
import { encrypt } from '@/lib/secrets'

import accountSummaries from '../fixtures/google/accountSummaries.json'
import sites from '../fixtures/google/sites.json'

let payload: Payload
let one: number
let two: number
const everything = { where: { id: { exists: true } } }

type Site = { siteUrl: string; permissionLevel: string }
/** What each login sees, by refresh token. An Error stands for a refused API. */
const world: Record<string, { sites: Site[] | Error; ga4: object | Error }> = {}

const wipe = async () => {
  await payload.delete({ collection: 'gsc-properties', ...everything })
  await payload.delete({ collection: 'ga4-properties', ...everything })
  await payload.delete({ collection: 'google-connections', ...everything })
  await payload.delete({ collection: 'users', ...everything })
}
const connection = async (email: string, refresh: string) =>
  (
    await payload.create({
      collection: 'google-connections',
      data: {
        kind: 'oauth',
        email,
        secret: encrypt(refresh),
        status: 'connected',
        scopes: dataScopes.join(' '),
      },
    })
  ).id
const gsc = async () =>
  (await payload.find({ collection: 'gsc-properties', depth: 0, sort: 'siteUrl' })).docs.map(
    (d) => ({
      site: d.siteUrl,
      via: d.access!.map((a) => a.connection),
      active: d.activeConnection,
      enabled: d.enabled,
    }),
  )

beforeAll(async () => {
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'client')
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'client-secret')
  payload = await getPayload({ config })
  vi.spyOn(OAuth2Client.prototype, 'request').mockImplementation(async function (
    this: OAuth2Client,
    opts,
  ) {
    const url = String(opts.url)
    const mine = world[this.credentials.refresh_token!]
    const answer = (data: unknown) => {
      if (data instanceof Error) throw data
      return { data } as never
    }
    if (url.includes('/sites')) {
      return answer(mine.sites instanceof Error ? mine.sites : { siteEntry: mine.sites })
    }
    if (url.includes('/accountSummaries')) return answer(mine.ga4)
    const name = url.match(/properties\/\d+/)![0]
    return answer({
      name,
      displayName: `Name of ${name}`,
      timeZone: 'Asia/Kuwait',
      currencyCode: 'KWD',
    })
  })
})
beforeEach(async () => {
  await wipe()
  one = await connection('one@example.com', 'r1')
  two = await connection('two@example.com', 'r2')
  world.r1 = { sites: sites.siteEntry, ga4: accountSummaries }
  world.r2 = { sites: [sites.siteEntry[0]], ga4: {} }
})
afterAll(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await wipe()
  await payload.destroy()
})

it('lists what a login can read, off by default, without unverified sites', async () => {
  expect(await discoverProperties(payload, one)).toMatchObject({ errors: [], found: 4 })
  expect(await gsc()).toEqual([
    { site: 'https://www.example.com/', via: [one], active: one, enabled: false },
    { site: 'sc-domain:example.com', via: [one], active: one, enabled: false },
  ])
  const ga4 = await payload.find({ collection: 'ga4-properties', sort: 'propertyId' })
  expect(ga4.docs).toMatchObject([
    {
      propertyId: 'properties/1001',
      accountName: 'Example',
      timeZone: 'Asia/Kuwait',
      enabled: false,
    },
    { propertyId: 'properties/1002', accountName: 'Example', currencyCode: 'KWD' },
  ])
})

it('keeps one row for a property two logins reach, even at the same moment', async () => {
  await Promise.all([discoverProperties(payload, one), discoverProperties(payload, two)])
  const shared = (await gsc()).find((p) => p.site === 'sc-domain:example.com')!
  expect([...shared.via].sort()).toEqual([one, two])

  const [first, other] = shared.active === one ? [one, two] : [two, one]
  world[first === one ? 'r1' : 'r2'].sites = []
  await discoverProperties(payload, first)
  expect((await gsc()).find((p) => p.site === 'sc-domain:example.com')).toMatchObject({
    via: [other],
    active: other,
  })
})

it('a refresh adds a newly shared property and keeps the enabled choice', async () => {
  await discoverProperties(payload, two)
  await payload.update({ collection: 'gsc-properties', ...everything, data: { enabled: true } })
  ;(world.r2.sites as Site[]).push({
    siteUrl: 'sc-domain:new.com',
    permissionLevel: 'siteFullUser',
  })
  expect((await discoverProperties(payload, two)).added).toEqual([
    expect.stringMatching(/^gsc-\d+$/),
  ])
  expect((await gsc()).map((p) => [p.site, p.enabled])).toEqual([
    ['sc-domain:example.com', true],
    ['sc-domain:new.com', false],
  ])
})

it('when one API is off, saves the other and says what to do', async () => {
  await discoverProperties(payload, one)
  world.r1.ga4 = Object.assign(
    new Error(
      'Google Analytics Admin API has not been used in project 1 before or it is disabled.',
    ),
    { status: 403 },
  )
  const { errors } = await discoverProperties(payload, one)
  expect(errors).toEqual([expect.stringContaining('Google Analytics Admin API is turned off')])
  expect((await payload.count({ collection: 'ga4-properties' })).totalDocs).toBe(2)
  const saved = await payload.findByID({ collection: 'google-connections', id: one })
  expect(saved.lastError).toBe(errors[0])
})

it('reads only what the login allows, and an outage does not revive an ended login', async () => {
  await discoverProperties(payload, one)
  const data = { scopes: dataScopes[0], status: 'needs_attention' as const }
  await payload.update({ collection: 'google-connections', id: one, data })
  world.r1.ga4 = new Error('must not be asked')
  expect(await discoverProperties(payload, one)).toMatchObject({ errors: [], found: 2 })
  const ga4 = await payload.find({ collection: 'ga4-properties', depth: 0 })
  expect(ga4.docs.map((doc) => doc.access)).toEqual([[], []])

  await payload.update({
    collection: 'google-connections',
    id: one,
    data: { scopes: dataScopes.join(' '), status: 'needs_attention' },
  })
  world.r1 = { sites: new Error('ENOTFOUND'), ga4: new Error('ENOTFOUND') }
  expect((await discoverProperties(payload, one)).errors).toHaveLength(2)
  const saved = await payload.findByID({ collection: 'google-connections', id: one })
  expect(saved.status).toBe('needs_attention')
})

it('an admin can refresh and switch a property on, and change nothing else', async () => {
  const data = { email: 'a@example.com', name: 'A', password: 'correct horse' }
  await payload.create({ collection: 'users', data: { ...data, role: 'admin' } })
  const { token } = await payload.login({ collection: 'users', data })
  const call = (handler: typeof REST_POST, method: string, path: string, auth = '', body = {}) =>
    handler(config)(
      new Request(`http://localhost/api/${path}`, {
        method,
        headers: { 'content-type': 'application/json', authorization: auth },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ slug: path.split('/') }) },
    )
  const refresh = `google-connections/${two}/refresh-properties`
  expect((await call(REST_POST, 'POST', refresh)).status).toBe(403)
  expect((await call(REST_POST, 'POST', refresh, `JWT ${token}`)).status).toBe(200)

  const { docs } = await payload.find({ collection: 'gsc-properties' })
  const patch = [REST_PATCH, 'PATCH', `gsc-properties/${docs[0].id}`] as const
  expect((await call(...patch, '', { enabled: true })).status).toBe(403)
  const body = { enabled: true, siteUrl: 'sc-domain:evil.com', access: [] }
  expect((await call(...patch, `JWT ${token}`, body)).status).toBe(200)
  expect(await gsc()).toEqual([
    { site: 'sc-domain:example.com', via: [two], active: two, enabled: true },
  ])
})
