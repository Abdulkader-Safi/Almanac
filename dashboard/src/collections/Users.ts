import { sql } from '@payloadcms/db-postgres'
import { APIError, Forbidden, type CollectionConfig } from 'payload'

import { isAdmin } from '../access/isAdmin'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: {
    // Every request re-reads the user row, so a long session still ends when the admin is disabled.
    tokenExpiration: 7 * 24 * 60 * 60,
    maxLoginAttempts: 10,
    lockTime: 15 * 60 * 1000,
    cookies: { sameSite: 'Lax', secure: process.env.ALMANAC_PUBLIC_URL?.startsWith('https://') },
  },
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
        // Payload checks for an empty table before it writes, so two first-admin forms sent at the
        // same moment would both pass. The lock makes the second wait and then see the first.
        const { db } = req.payload.db.sessions![(await req.transactionID)!]
        await (db as typeof req.payload.db.drizzle).execute(
          sql`select pg_advisory_xact_lock(hashtext('almanac:create-user'))`,
        )
        const { totalDocs } = await req.payload.count({ collection: 'users', req })
        if (totalDocs === 0) return { ...data, role: 'admin', disabled: false }
        // Holds for the Local API too: code that adds a user passes the admin as `user`.
        if (!isAdmin({ req })) throw new Forbidden(req.t)
        return data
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
