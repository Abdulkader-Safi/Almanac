import { Forbidden, type CollectionConfig } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { auditLogEndpoints } from '../endpoints/auditLog'

const never = () => false

/** Who asked or changed what. Written by `audit()`, kept forever, and nobody can change an entry. */
export const AuditLog: CollectionConfig = {
  slug: 'audit-log',
  endpoints: auditLogEndpoints,
  access: { read: isAdmin, create: never, update: never, delete: never },
  hooks: {
    beforeOperation: [
      // Holds for server code too, which skips `access`.
      ({ operation, req }) => {
        if (/^(update|delete|restore)/.test(operation)) throw new Forbidden(req.t)
      },
    ],
  },
  timestamps: false,
  indexes: [{ fields: ['user', 'at'] }, { fields: ['tool', 'at'] }],
  fields: [
    {
      name: 'at',
      type: 'date',
      required: true,
      index: true,
      defaultValue: () => new Date().toISOString(),
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      options: ['mcp_call', 'admin_action', 'sign_in'],
    },
    { name: 'user', type: 'relationship', relationTo: 'users' }, // empty once they are deleted
    { name: 'userEmail', type: 'text', required: true }, // as it was at the time
    { name: 'clientName', type: 'text', required: true }, // the AI app, or "Dashboard"
    { name: 'tool', type: 'text', required: true }, // or the action, such as assign_property
    { name: 'properties', type: 'json' }, // site URLs and "properties/123" ids
    { name: 'args', type: 'json' },
    {
      name: 'source',
      type: 'select',
      required: true,
      defaultValue: 'none',
      options: ['history', 'google', 'mixed', 'none', 'umami'],
    },
    { name: 'googleCalls', type: 'number', required: true, defaultValue: 0 },
    { name: 'resultChars', type: 'number' },
    { name: 'durationMs', type: 'number' },
    {
      name: 'outcome',
      type: 'select',
      required: true,
      defaultValue: 'ok',
      options: ['ok', 'denied', 'error'],
    },
    { name: 'error', type: 'text' },
  ],
}
