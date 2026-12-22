import type { CollectionConfig } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { plainDate } from './history'

const never = () => false

/** Every piece of background fetching: what it covers and how far it is. The worker picks them up. */
export const SyncRuns: CollectionConfig = {
  slug: 'sync-runs',
  access: { read: isAdmin, create: never, update: never, delete: never },
  lockDocuments: false,
  indexes: [{ fields: ['source', 'propertyRef', 'createdAt'] }],
  fields: [
    { name: 'source', type: 'select', required: true, options: ['gsc', 'ga4'] },
    { name: 'propertyRef', type: 'number', required: true },
    { name: 'kind', type: 'select', required: true, options: ['backfill', 'nightly', 'resync'] },
    plainDate('dateStart', true),
    plainDate('dateEnd', true),
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'queued',
      index: true,
      options: ['queued', 'running', 'done', 'failed', 'paused_quota'],
    },
    { name: 'progress', type: 'number', required: true, defaultValue: 0 },
    { name: 'googleCalls', type: 'number', required: true, defaultValue: 0 },
    { name: 'error', type: 'text' },
    { name: 'askedBy', type: 'relationship', relationTo: 'users' }, // the admin, for a re-sync
    { name: 'attempts', type: 'number', required: true, defaultValue: 0 }, // failures in a row
    { name: 'waitUntil', type: 'date' }, // not before this time: a pause, or the next try
    { name: 'startedAt', type: 'date' },
    { name: 'finishedAt', type: 'date' },
  ],
}
