import config from '@payload-config'
import { getPayload } from 'payload'

import { dataScopes } from '../../src/lib/google/oauth'
import { encrypt } from '../../src/lib/secrets'

// The example accounts from the design. Run with `pnpm payload run`, on the e2e database only.
if (!process.env.DATABASE_URL?.endsWith('_e2e_test')) throw new Error('Not the e2e database')
const payload = await getPayload({ config })
const everything = { where: { id: { exists: true } } }
for (const collection of ['gsc-properties', 'ga4-properties', 'google-connections'] as const) {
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

await gsc('sc-domain:mapleandpine.example', [[anna, owner]])
await gsc('sc-domain:pine-studio.example', [[anna, owner]])
await gsc('https://notes.mapleandpine.example/', [[anna, owner]])
await gsc('sc-domain:foldworks.example', [
  [anna, full],
  [team, owner],
])
await gsc('sc-domain:old-portfolio.example', [[anna, owner]], anna, false)
await gsc('https://journal.foldworks.example/', [[team, owner]])
await gsc('sc-domain:cedarandsalt.example', [[seo, full]], null)
await gsc('https://shop.cedarandsalt.example/', [[seo, full]], null)
await gsc('sc-domain:harborlight.example', [[robot, full]])
await ga4('mapleandpine.example', 331840217, anna)
await ga4('Pine Studio', 402118856, anna)
await ga4('Foldworks', 387201944, anna)
await ga4('Notes', 331902774, anna, true, false)
await ga4('Cedar & Salt', 298114573, seo, false)
await ga4('Cedar & Salt Shop', 298117740, seo, false)
await payload.destroy()
process.exit(0)
