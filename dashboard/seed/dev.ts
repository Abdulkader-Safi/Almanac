import config from '@payload-config'
import { getPayload } from 'payload'

import type { Property } from '../src/lib/sync/runs'
import { fillHistory, ga4Sizes, gscSizes } from './rows'

// One admin, one user and two made-up properties with 60 days of numbers, to try the tools without
// Google. For an empty development database: `pnpm seed`. Both sign in with the password below.
const password = 'almanac-development'

const payload = await getPayload({ config })
const count = async (collection: 'gsc-properties' | 'ga4-properties' | 'google-connections') =>
  (await payload.count({ collection })).totalDocs
const taken =
  (await count('gsc-properties')) +
  (await count('ga4-properties')) +
  (await count('google-connections'))
if (taken || process.env.NODE_ENV === 'production') {
  console.error(
    'This database has properties or Google accounts in it. The seed is for an empty one.',
  )
  process.exit(1)
}

const on = { enabled: true, backfillStatus: 'none' } as const
const gsc = await payload.create({
  collection: 'gsc-properties',
  data: { ...on, siteUrl: 'sc-domain:foldworks.example', propertyType: 'domain' },
})
const ga4 = await payload.create({
  collection: 'ga4-properties',
  data: {
    ...on,
    propertyId: 'properties/100000001',
    displayName: 'Foldworks',
    accountName: 'Foldworks',
    timeZone: 'Asia/Kuwait',
    currencyCode: 'KWD',
  },
})
await fillHistory(payload, gsc as Property, 60, gscSizes)
await fillHistory(payload, ga4 as Property, 60, ga4Sizes)

// ALMANAC_ADMIN_EMAIL may have made an admin already.
const { docs } = await payload.find({
  collection: 'users',
  where: { role: { equals: 'admin' } },
  limit: 1,
})
const admin =
  docs[0] ??
  (await payload.create({
    collection: 'users',
    data: { name: 'Admin', email: 'admin@example.com', password, role: 'admin' },
  }))
await payload.create({
  collection: 'users',
  data: {
    name: 'Noor',
    email: 'noor@example.com',
    password,
    role: 'user',
    gscProperties: [gsc.id],
    ga4Properties: [ga4.id],
  },
  user: { ...admin, collection: 'users' },
})
console.log(`Ready: ${admin.email} (admin) and noor@example.com. The password is in seed/dev.ts.`)
await payload.destroy()
process.exit(0)
