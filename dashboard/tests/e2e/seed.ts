import config from '@payload-config'
import { getPayload } from 'payload'

import { dataScopes } from '../../src/lib/google/oauth'
import { encrypt } from '../../src/lib/secrets'

// The example accounts from the design. Run with `pnpm payload run`, on the e2e database only.
if (!process.env.DATABASE_URL?.endsWith('_e2e_test')) throw new Error('Not the e2e database')
const payload = await getPayload({ config })
const everything = { where: { id: { exists: true } } }
for (const collection of [
  'sync-runs',
  'gsc-properties',
  'ga4-properties',
  'google-connections',
] as const) {
  await payload.delete({ collection, ...everything })
}

const connect = async (email: string, extra: object = {}) =>
  (
    await payload.create({
      collection: 'google-connections',
      data: {
        kind: 'oauth',
        email,
        secret: encrypt('not a real login'),
        scopes: dataScopes.join(' '),
        status: 'connected',
        lastCheckedAt: '2026-12-22T07:00:00.000Z',
        lastWorkedAt: '2026-12-22T07:00:00.000Z',
        ...extra,
      },
    })
  ).id
const anna = await connect('anna@mapleandpine.example')
const team = await connect('team@foldworks.example', { scopes: dataScopes[0] })
const seo = await connect('seo@cedarandsalt.example', {
  status: 'needs_attention',
  lastError: 'Google ended this login.',
  lastWorkedAt: '2026-12-20T00:00:00.000Z',
})
const robot = await connect('almanac-reader@cedar-seo.iam.gserviceaccount.com', {
  kind: 'service_account',
})

const owner = 'siteOwner'
const full = 'siteFullUser'
const gsc = async (
  siteUrl: string,
  readers: [number, string][],
  active: number | null = readers[0][0],
  enabled = true,
) =>
  payload.create({
    collection: 'gsc-properties',
    data: {
      siteUrl,
      propertyType: siteUrl.startsWith('sc-domain:') ? 'domain' : 'url_prefix',
      access: readers.map(([connection, permissionLevel]) => ({ connection, permissionLevel })),
      activeConnection: active,
      enabled,
      backfillStatus: 'none',
    },
  })
const ga4 = async (displayName: string, id: number, connection: number, active = true, on = true) =>
  payload.create({
    collection: 'ga4-properties',
    data: {
      displayName,
      propertyId: `properties/${id}`,
      accountName: displayName,
      timeZone: 'Asia/Kuwait',
      access: [{ connection }],
      activeConnection: active ? connection : null,
      enabled: on,
      backfillStatus: 'none',
    },
  })

const maple = await gsc('sc-domain:mapleandpine.example', [[anna, owner]])
await gsc('sc-domain:pine-studio.example', [[anna, owner]])
await gsc('https://notes.mapleandpine.example/', [[anna, owner]])
const fold = await gsc('sc-domain:foldworks.example', [
  [anna, full],
  [team, owner],
])
await gsc('sc-domain:old-portfolio.example', [[anna, owner]], anna, false)
const journal = await gsc('https://journal.foldworks.example/', [[team, owner]])
const cedar = await gsc('sc-domain:cedarandsalt.example', [[seo, full]], null)
await gsc('https://shop.cedarandsalt.example/', [[seo, full]], null)
await gsc('sc-domain:harborlight.example', [[robot, full]])
await ga4('mapleandpine.example', 331840217, anna)
await ga4('Pine Studio', 402118856, anna)
const foldGa4 = await ga4('Foldworks', 387201944, anna)
await ga4('Notes', 331902774, anna, true, false)
await ga4('Cedar & Salt', 298114573, seo, false)
await ga4('Cedar & Salt Shop', 298117740, seo, false)

// The sync states of the design. The other properties wait for their first sync.
await payload.delete({ collection: 'sync-runs', ...everything })
const history = { historyFrom: '2025-08-01', historyTo: '2026-12-21' }
const synced = {
  ...history,
  backfillStatus: 'done',
  backfillProgress: 100,
  lastSyncAt: '2026-12-22T00:10:00.000Z',
} as const
const run = (source: 'gsc' | 'ga4', propertyRef: number, extra: object) =>
  payload.create({
    collection: 'sync-runs',
    data: {
      source,
      propertyRef,
      kind: 'nightly',
      status: 'done',
      dateStart: '2026-12-13',
      dateEnd: '2026-12-22',
      progress: 100,
      googleCalls: 66,
      attempts: 0,
      startedAt: '2026-12-22T00:10:00.000Z',
      finishedAt: '2026-12-22T00:10:48.000Z',
      ...extra,
    },
  })
const year = { kind: 'backfill', dateStart: '2025-08-23', dateEnd: '2026-12-22' }
const collection = 'gsc-properties'
await payload.update({ collection, id: fold.id, data: synced })
await run('gsc', fold.id, { ...year, googleCalls: 1204, finishedAt: '2026-12-22T00:51:00.000Z' })
await run('gsc', fold.id, {})
await payload.update({
  collection,
  id: cedar.id,
  data: { ...synced, historyTo: '2026-12-19', lastSyncAt: '2026-12-19T00:10:00.000Z' },
})
await run('gsc', cedar.id, { status: 'failed', error: 'Google ended this login.', googleCalls: 1 })
await payload.update({
  collection,
  id: journal.id,
  data: { ...synced, lastError: 'Search Console API is switched off.' },
})
await run('gsc', journal.id, { status: 'failed', error: 'Search Console API is switched off.' })
const running = { ...history, backfillStatus: 'running', backfillProgress: 62 } as const
await payload.update({
  collection,
  id: maple.id,
  data: { ...running, historyFrom: '2026-02-23' },
})
await run('gsc', maple.id, { ...year, status: 'running', progress: 62, finishedAt: null })
await payload.update({
  collection: 'ga4-properties',
  id: foldGa4.id,
  data: { ...running, historyFrom: '2026-06-23', backfillProgress: 38 },
})
await run('ga4', foldGa4.id, {
  ...year,
  status: 'paused_quota',
  progress: 38,
  finishedAt: null,
  waitUntil: '2099-01-01T08:00:00.000Z',
  error: "Google's Analytics quota for this property is used up, try again in 15 minutes.",
})
await payload.destroy()
process.exit(0)
