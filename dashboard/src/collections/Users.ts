import {
  APIError,
  Forbidden,
  LockedAuth,
  ValidationError,
  type CollectionConfig,
  type Field,
  type PayloadRequest,
} from 'payload'

import { isAdmin } from '../access/isAdmin'
import { allow, forgive, ipOf, PER_IP } from '../lib/attempts'
import { lock } from '../lib/lock'

type PropertyCollection = 'gsc-properties' | 'ga4-properties'
const never = () => false

/**
 * What a user can ask about. Only a property that is on can be added. One that is turned off later
 * stays on the list, so turning it on again gives it back.
 */
const properties = (name: string, relationTo: PropertyCollection): Field => ({
  name,
  type: 'relationship',
  relationTo,
  hasMany: true,
  validate: async (value: unknown, { previousValue, req }: ValidateArgs) => {
    const list = (Array.isArray(value) ? value : []) as unknown[]
    const had = (Array.isArray(previousValue) ? previousValue : []) as unknown[]
    const added = [...new Set(list.filter((id) => !had.includes(id)))]
    if (!added.length) return true
    const refused = "This property isn't on, so it can't be assigned."
    if (!added.every(Number.isInteger)) return refused
    const { totalDocs } = await req.payload.count({
      collection: relationTo,
      where: { id: { in: added }, enabled: { equals: true } },
      req,
    })
    return totalDocs === added.length || refused
  },
})
type ValidateArgs = { previousValue?: unknown; req: PayloadRequest }

/**
 * What a sign-in attempt counts against. Payload's own lock covers only accounts that exist, so on
 * its own it would show a stranger which emails are real.
 */
const limits = (req: PayloadRequest, email: unknown): [key: string, max: number][] => {
  const ip = ipOf(req.headers)
  return [
    ...(ip ? [[`sign-in-ip:${ip}`, PER_IP] as [string, number]] : []),
    [`sign-in:${String(email).trim().toLowerCase().slice(0, 254)}`, 10],
  ]
}

const onlyAdmin = 'This is the only admin who can sign in.'

/** False when nobody else could open the dashboard. The lock stops two admins removing each other. */
async function anotherAdmin(req: PayloadRequest, id: number | string) {
  await lock(req, 'admins')
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: { role: { equals: 'admin' }, disabled: { not_equals: true }, id: { not_equals: id } },
    req,
  })
  return totalDocs > 0
}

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
      ({ args, operation, req }) => {
        if (operation === 'login') {
          // Counted before the password check, so many guesses sent at once can't slip through.
          for (const [key, max] of limits(req, args.data?.email)) {
            if (!allow(key, max)) throw new LockedAuth(req.t)
          }
        }
        // Admins reset passwords by hand. With no mailer, Payload would print the reset link to the log.
        if (operation === 'forgotPassword') {
          throw new APIError('Ask your admin to reset your password.', 403, null, true)
        }
      },
    ],
    beforeChange: [
      async ({ data, operation, originalDoc, req }) => {
        if (operation !== 'create') {
          const after = { ...originalDoc, ...data }
          const wasAdmin = isAdmin({ req: { user: originalDoc } })
          if (req.user && wasAdmin && !isAdmin({ req: { user: after } })) {
            if (!(await anotherAdmin(req, originalDoc.id))) {
              const path = after.disabled ? 'disabled' : 'role'
              throw new ValidationError({ errors: [{ message: onlyAdmin, path }] })
            }
          }
          if (Boolean(after.disabled) === Boolean(originalDoc.disabled)) return data
          return { ...data, disabledAt: after.disabled ? new Date().toISOString() : null }
        }
        // Payload checks for an empty table before it writes, so two first-admin forms sent at the
        // same moment would both pass. The lock makes the second wait and then see the first.
        await lock(req, 'create-user')
        const { totalDocs } = await req.payload.count({ collection: 'users', req })
        if (totalDocs === 0) return { ...data, role: 'admin', disabled: false }
        // Holds for the Local API too: code that adds a user passes the admin as `user`.
        if (!isAdmin({ req })) throw new Forbidden(req.t)
        return { ...data, createdBy: req.user!.id }
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if (req.user && !(await anotherAdmin(req, id))) {
          throw new APIError(onlyAdmin, 400, null, true)
        }
        // Their AI apps stop working. These rows can't exist without a user.
        for (const collection of ['oauth-codes', 'oauth-tokens'] as const) {
          await req.payload.delete({ collection, where: { user: { equals: id } }, req })
        }
      },
    ],
    // Runs after the password check, so it never tells a stranger that an account exists.
    beforeLogin: [
      ({ req, user }) => {
        for (const [key] of limits(req, user.email)) forgive(key) // only failures count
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
    { name: 'disabledAt', type: 'date', access: { create: never, update: never } },
    {
      name: 'createdBy', // empty for the first admin
      type: 'relationship',
      relationTo: 'users',
      access: { create: never, update: never },
    },
    properties('gscProperties', 'gsc-properties'),
    properties('ga4Properties', 'ga4-properties'),
  ],
}
