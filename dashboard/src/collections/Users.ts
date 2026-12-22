import { APIError, type CollectionConfig } from 'payload'

import { isAdmin } from '../access/isAdmin'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { useAsTitle: 'email', defaultColumns: ['email', 'name', 'role', 'disabled'] },
  auth: true,
  access: {
    admin: isAdmin,
    create: isAdmin,
    read: isAdmin,
    update: isAdmin,
    delete: isAdmin,
    unlock: isAdmin,
  },
  hooks: {
    beforeOperation: [
      ({ operation }) => {
        // Admins reset passwords by hand. With no mailer, Payload would print the reset link to the log.
        if (operation === 'forgotPassword') {
          throw new APIError('Ask your admin to reset your password.', 403, null, true)
        }
      },
    ],
    beforeChange: [
      async ({ data, operation, req }) => {
        if (operation !== 'create') return data
        const { totalDocs } = await req.payload.count({ collection: 'users', req })
        return totalDocs === 0 ? { ...data, role: 'admin', disabled: false } : data
      },
    ],
    // Runs after the password check, so it never tells a stranger that an account exists.
    beforeLogin: [
      ({ req, user }) => {
        if (user.disabled) {
          throw new APIError('This account is disabled, ask your admin.', 403, null, true)
        }
        // User accounts only sign in on the MCP page, which goes through the Local API.
        if (req.payloadAPI === 'REST' && user.role !== 'admin') {
          throw new APIError('Only admins can open the dashboard.', 403, null, true)
        }
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'user',
      options: ['admin', 'user'],
    },
    { name: 'disabled', type: 'checkbox', defaultValue: false },
  ],
}
