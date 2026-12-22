import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Field,
} from 'payload'

import { isAdmin } from '../access/isAdmin'
import { audit } from '../lib/audit'
import { propertyKey } from '../lib/propertyKey'
import { queueBackfill, stopRuns } from '../lib/sync/runs'
import { plainDate } from './history'

const never = () => false
const access = { read: isAdmin, create: never, update: isAdmin, delete: never }

type Slug = 'gsc-properties' | 'ga4-properties'

/** Switching a property on starts a backfill. It skips what is saved, so it also fills a gap. */
const resetBackfill: CollectionBeforeChangeHook = ({ data, originalDoc, operation }) => {
  if (operation !== 'update' || data.enabled === undefined) return data
  if (data.enabled === originalDoc.enabled) return data
  if (data.enabled) return { ...data, backfillStatus: 'queued', backfillProgress: 0 }
  return originalDoc.backfillStatus === 'done' ? data : { ...data, backfillStatus: 'none' }
}

const afterSwitch: CollectionAfterChangeHook = async (change) => {
  const { collection, previousDoc, operation, req } = change
  if (operation !== 'update') return
  // The whole row: the `doc` a hook gets holds only what the request's `select` asked back.
  const slug = collection.slug as Slug
  const doc = await req.payload.findByID({ collection: slug, id: change.doc.id, depth: 0, req })
  if (doc.enabled === previousDoc.enabled) return
  if (doc.enabled) await queueBackfill(req, doc)
  else await stopRuns(req, doc)
  if (!req.user) return
  await audit(req, req.user, {
    kind: 'admin_action',
    tool: doc.enabled ? 'enable_property' : 'disable_property',
    properties: [propertyKey(doc)],
  })
}
const hooks = { beforeChange: [resetBackfill], afterChange: [afterSwitch] }

/** Over REST an admin can only switch a property on or off. Discovery and sync write the rest. */
const readOnly = (fields: Field[]) =>
  fields.map((field) =>
    'name' in field && field.name !== 'enabled'
      ? ({ ...field, access: { create: never, update: never } } as Field)
      : field,
  )

const shared: Field[] = [
  { name: 'enabled', type: 'checkbox', required: true, defaultValue: false, index: true },
  {
    name: 'access', // every connection that can read the property
    type: 'array',
    fields: [
      {
        name: 'connection',
        type: 'relationship',
        relationTo: 'google-connections',
        required: true,
      },
      { name: 'permissionLevel', type: 'text' },
    ],
  },
  { name: 'activeConnection', type: 'relationship', relationTo: 'google-connections' },
  // The first and last saved date. Empty until something is fetched.
  plainDate('historyFrom'),
  plainDate('historyTo'),
  {
    name: 'backfillStatus',
    type: 'select',
    required: true,
    defaultValue: 'none',
    options: ['none', 'queued', 'running', 'done', 'failed'],
  },
  { name: 'backfillProgress', type: 'number', min: 0, max: 100, defaultValue: 0 },
  { name: 'lastSyncAt', type: 'date' },
  { name: 'lastError', type: 'text' },
]

export const GscProperties: CollectionConfig = {
  slug: 'gsc-properties',
  access,
  hooks,
  fields: readOnly([
    { name: 'siteUrl', type: 'text', required: true, unique: true },
    {
      name: 'propertyType',
      type: 'select',
      required: true,
      options: ['domain', 'url_prefix', 'platform'],
    },
    ...shared,
  ]),
}

export const Ga4Properties: CollectionConfig = {
  slug: 'ga4-properties',
  access,
  hooks,
  fields: readOnly([
    { name: 'propertyId', type: 'text', required: true, unique: true }, // properties/123456789
    { name: 'displayName', type: 'text', required: true },
    { name: 'accountName', type: 'text' },
    { name: 'timeZone', type: 'text' },
    { name: 'currencyCode', type: 'text' },
    ...shared,
  ]),
}
