import config from '@payload-config'
import { getPayload } from 'payload'

import { dataScopes } from '../../src/lib/google/oauth'
import { encrypt } from '../../src/lib/secrets'
import type { Property } from '../../src/lib/sync/runs'
import { fillHistory, ga4Sizes, gscSizes } from '../../seed/rows'

// The example accounts from the design. Run with `pnpm payload run`, on the e2e database only.
if (!process.env.DATABASE_URL?.endsWith('_e2e_test')) throw new Error('Not the e2e database')
const payload = await getPayload({ config })
const everything = { where: { id: { exists: true } } }
// Saved numbers hold on to their property, so they go first.
await payload.db.drizzle.execute(
  'truncate gsc_rows, ga4_rows, coverage, report_cache, url_inspections',
)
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
const harbor = await gsc('sc-domain:harborlight.example', [[robot, full]])
await ga4('mapleandpine.example', 331840217, anna)
const pine = await ga4('Pine Studio', 402118856, anna)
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

// One property of each kind with everything its page can show.
await fillHistory(payload, harbor as Property, 60, gscSizes)
await fillHistory(payload, pine as Property, 60, ga4Sizes)
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString()
const site = 'https://harborlight.example'
const t = payload.db.tables
const pages = [
  ['/', 'PASS', 'Submitted and indexed'],
  ['/menu', 'PASS', 'Submitted and indexed'],
  ['/old-offer', 'NEUTRAL', 'Crawled - currently not indexed'],
  ['/a-page-with-a-very-long-address-that-has-to-fit-on-a-phone-too', 'NEUTRAL', 'Crawled - currently not indexed'], // prettier-ignore
  ['/new', 'NEUTRAL', 'URL is unknown to Google'],
]
await payload.db.drizzle.insert(t.url_inspections).values(
  pages.map(([path, verdict, coverageState]) => ({
    property: harbor.id,
    url: site + path,
    verdict,
    coverageState,
    result: {},
    fetchedAt: day(1),
  })),
)
const ai = { type: 'web', scope: 'generativeAi' }
const dates = { dateStart: day(30).slice(0, 10), dateEnd: day(3).slice(0, 10) }
const cached = (kind: string, request: object, result: object, extra = {}) => ({
  source: 'gsc',
  propertyRef: harbor.id,
  kind,
  requestHash: JSON.stringify(request) + kind,
  request,
  result,
  fetchedAt: day(1),
  ...extra,
})
await payload.db.drizzle.insert(t.report_cache).values([
  cached(
    'report',
    { ...ai, dimensions: [] },
    { rows: [{ clicks: 264, impressions: 5120 }] },
    dates,
  ),
  cached('report', { ...ai, dimensions: ['page'] }, { rows: [{ keys: [`${site}/menu`], clicks: 83, impressions: 900 }] }, dates), // prettier-ignore
  cached('sitemaps', {}, {
    sitemap: [
      { path: `${site}/sitemap.xml`, errors: '0', warnings: '0', lastDownloaded: day(2), contents: [{ type: 'web', submitted: '42' }] },
      { path: `${site}/old-sitemap.xml`, errors: '2', warnings: '1', lastDownloaded: day(90), contents: [] },
    ],
  }), // prettier-ignore
])
const ga4Names = ['activeUsers', 'newUsers', 'sessions', 'engagedSessions', 'screenPageViews', 'keyEvents', 'userEngagementDuration'] // prettier-ignore
const analytics = { source: 'ga4', propertyRef: pine.id }
const november = { dateStart: '2026-11-01', dateEnd: '2026-11-30', final: true }
await payload.db.drizzle.insert(t.report_cache).values([
  cached(
    'report',
    { dimensions: [], dateRanges: [{}], metrics: ga4Names.map((name) => ({ name })) },
    {
      metricHeaders: ga4Names.map((name) => ({ name })),
      rows: [{ metricValues: [18204, 15011, 31877, 19002, 95631, 640, 1434465].map((n) => ({ value: String(n) })) }], // prettier-ignore
    },
    { ...analytics, ...november },
  ),
  cached(
    'annotations',
    {},
    {
      all: [
        { title: 'New menu page', description: 'The old one redirects to it, so its views move.', annotationDate: { year: 2026, month: 12, day: 2 } }, // prettier-ignore
        { title: 'Tag changed', annotationDate: { year: 2026, month: 11, day: 9 }, systemGenerated: true }, // prettier-ignore
      ],
    },
    analytics,
  ),
  cached(
    'property_details',
    {},
    {
      streams: [
        { displayName: 'Studio site', type: 'WEB_DATA_STREAM', webStreamData: { defaultUri: 'https://pine-studio.example' } }, // prettier-ignore
      ],
    },
    analytics,
  ),
])
await payload.destroy()
process.exit(0)
