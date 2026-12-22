import type { CollectionConfig } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { refreshProperties } from '../endpoints/connections'

const never = () => false

/** Admins read these over REST. Only server code writes them. */
export const GoogleConnections: CollectionConfig = {
  slug: 'google-connections',
  access: { read: isAdmin, create: never, update: never, delete: never },
  endpoints: [refreshProperties],
  fields: [
    { name: 'kind', type: 'select', required: true, options: ['oauth', 'service_account'] },
    { name: 'email', type: 'text', required: true, unique: true },
    {
      name: 'secret', // from encrypt(): a refresh token or a service account key
      type: 'text',
      access: { read: never, create: never, update: never },
    },
    { name: 'scopes', type: 'text' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'connected',
      options: ['connected', 'needs_attention', 'disconnected'],
    },
    { name: 'lastError', type: 'text' },
    { name: 'lastCheckedAt', type: 'date' },
    { name: 'addedBy', type: 'relationship', relationTo: 'users' },
  ],
}
