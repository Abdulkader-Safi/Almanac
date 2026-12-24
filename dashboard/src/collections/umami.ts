import type { CollectionAfterChangeHook, CollectionConfig, Field } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { umamiEndpoints } from '../endpoints/umami'
import { audit } from '../lib/audit'
import { propertyKey } from '../lib/propertyKey'

const never = () => false

/** Umami servers. Only server code writes them. */
export const UmamiConnections: CollectionConfig = {
  slug: 'umami-connections',
  access: { read: isAdmin, create: never, update: never, delete: never },
  endpoints: umamiEndpoints,
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'url', type: 'text', required: true, unique: true }, // from umamiLink()
    {
      name: 'secret', // from encrypt(): the API key
      type: 'text',
      required: true,
      access: { read: never, create: never, update: never },
    },
    { name: 'lastError', type: 'text' }, // empty when the last check worked
    { name: 'lastCheckedAt', type: 'date' },
    { name: 'addedBy', type: 'relationship', relationTo: 'users' },
  ],
}

const auditSwitch: CollectionAfterChangeHook = async ({
  doc: { id },
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update' || !req.user) return
  // The whole row: the `doc` a hook gets holds only what the request's `select` asked back.
  const doc = await req.payload.findByID({ collection: 'umami-properties', id, depth: 0, req })
  if (doc.enabled === previousDoc.enabled) return
  await audit(req, req.user, {
    kind: 'admin_action',
    tool: doc.enabled ? 'enable_property' : 'disable_property',
    properties: [propertyKey(doc)],
  })
}

/** Over REST an admin can only switch a property on or off. */
const readOnly = { create: never, update: never }
const found: Field[] = [
  {
    name: 'connection',
    type: 'relationship',
    relationTo: 'umami-connections',
    required: true,
    access: readOnly,
  },
  { name: 'websiteId', type: 'text', required: true, index: true, access: readOnly },
  { name: 'name', type: 'text', required: true, access: readOnly },
  { name: 'domain', type: 'text', access: readOnly },
]

/** The websites in Umami. Nothing is synced for them, so they are on from the start. */
export const UmamiProperties: CollectionConfig = {
  slug: 'umami-properties',
  access: { read: isAdmin, create: never, update: isAdmin, delete: never },
  hooks: { afterChange: [auditSwitch] },
  indexes: [{ fields: ['connection', 'websiteId'], unique: true }],
  fields: [
    { name: 'enabled', type: 'checkbox', required: true, defaultValue: true, index: true },
    ...found,
  ],
}
