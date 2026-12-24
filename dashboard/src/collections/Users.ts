import { pbkdf2 } from 'node:crypto'
import { promisify } from 'node:util'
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
import { audit } from '../lib/audit'
import { allow, forgive, ipOf, PER_IP } from '../lib/attempts'
import { lock } from '../lib/lock'
import { tellPasswordChanged } from '../lib/mail'
import { removeDevices } from '../lib/push'
import { signOutApps } from '../lib/oauth/tokens'
import { propertyKey } from '../lib/propertyKey'

type PropertyCollection = 'gsc-properties' | 'ga4-properties' | 'umami-properties'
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

/** Payload hashes the password only when the email exists. This makes both answers take as long. */
async function hashForNobody(req: PayloadRequest, data?: { email?: unknown; password?: unknown }) {
  if (typeof data?.email !== 'string' || typeof data.password !== 'string') return
  if (!data.password.trim()) return // refused before Payload looks anyone up
  const email = data.email.trim().toLowerCase()
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: { email: { equals: email } },
    req,
  })
  if (totalDocs) return
  const { passwordHashIterations } = req.payload.config.auth
  await promisify(pbkdf2)(data.password, 'nobody', passwordHashIterations, 32, 'sha256')
}

/** What a sign-in attempt counts against. */
const limits = (req: PayloadRequest, email: unknown): [key: string, max: number][] => {
  const ip = ipOf(req.headers)
  return [
    ...(ip ? [[`sign-in-ip:${ip}`, PER_IP] as [string, number]] : []),
    [`sign-in:${String(email).trim().toLowerCase().slice(0, 254)}`, 10],
  ]
}

type Doc = Record<string, unknown> & { id: number; email: string }

/** Set by a hook that runs before the change, for one that runs after. A request can change many users. */
const newPasswords = (req: PayloadRequest) =>
  (req.context.newPasswords ??= new Set()) as Set<number | string>
const deletedEmails = (req: PayloadRequest) =>
  (req.context.deletedEmails ??= new Map()) as Map<number | string, string>

/** The whole row. The `doc` a hook gets holds only what the request's `select` asked back. */
const wholeUser = async (req: PayloadRequest, id: number | string) =>
  (await req.payload.findByID({ collection: 'users', id, depth: 0, req })) as unknown as Doc

/** What an admin did to a user, one entry for each kind of change. */
async function auditChange(req: PayloadRequest, doc: Doc, before: Doc | null) {
  // The first admin makes their own account. Any other change without a user is Almanac's own work.
  const by = req.user ?? (before ? null : doc)
  if (!by) return
  const log = (tool: string, more: { properties?: string[]; args?: object } = {}) =>
    audit(req, by, {
      kind: 'admin_action',
      tool,
      ...more,
      args: { user: doc.email, userId: doc.id, ...more.args },
    })
  const changed = (name: string) => (before?.[name] ?? null) !== (doc[name] ?? null)

  if (!before) await log('create_user', { args: { role: doc.role } })
  else {
    if (changed('name') || changed('email')) {
      await log('edit_user', {
        args: { name: doc.name, ...(changed('email') && { was: before.email }) },
      })
    }
    if (changed('role')) await log('change_role', { args: { role: doc.role } })
    if (Boolean(before.disabled) !== Boolean(doc.disabled)) {
      await log(doc.disabled ? 'disable_user' : 'enable_user')
    }
    if (newPasswords(req).delete(doc.id)) {
      await log('set_password')
      await removeDevices({ payload: req.payload, req }, doc.id)
      void tellPasswordChanged(req.payload, doc)
    }
  }

  const lists = async (from: Doc | null, to: Doc | null) => {
    const ids = (user: Doc | null, name: string) =>
      ((user?.[name] ?? []) as (number | { id: number })[]).map((p) =>
        typeof p === 'object' ? p.id : p,
      )
    const extra = (name: string) => ids(to, name).filter((id) => !ids(from, name).includes(id))
    const find = async (collection: PropertyCollection, list: number[]) =>
      list.length
        ? (
            await req.payload.find({
              collection,
              where: { id: { in: list } },
              pagination: false,
              depth: 0,
              req,
            })
          ).docs
        : []
    const [gsc, ga4, umami] = [
      await find('gsc-properties', extra('gscProperties')),
      await find('ga4-properties', extra('ga4Properties')),
      await find('umami-properties', extra('umamiProperties')),
    ]
    return [...gsc, ...ga4, ...umami].map(propertyKey)
  }
  const added = await lists(before, doc)
  if (added.length) await log('assign_property', { properties: added })
  const removed = await lists(doc, before)
  if (before && removed.length) await log('unassign_property', { properties: removed })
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
    // Only the ids of someone's properties. Payload would load each one, with its Google connections.
    depth: 0,
    // Every request re-reads the user row, so a long session still ends when the admin is disabled.
    // `startSession` makes it a day without "Keep me signed in".
    tokenExpiration: 30 * 24 * 60 * 60,
    // The limit is in the beforeOperation hook. Payload's own lock is for accounts that exist and runs
    // on another clock, so with both on, a stranger could tell a real email from a made-up one.
    maxLoginAttempts: Number.MAX_SAFE_INTEGER,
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
      async ({ args, operation, req }) => {
        if (operation === 'login') {
          // Counted before the password check, so many guesses sent at once can't slip through.
          for (const [key, max] of limits(req, args.data?.email)) {
            if (!allow(key, max)) throw new LockedAuth(req.t)
          }
          await hashForNobody(req, args.data)
        }
        // Only through `lib/resetPassword.ts`, which limits the tries and writes the email.
        if (/^(forgot|reset)Password$/.test(operation) && !req.context.byEmail) {
          throw new APIError('Use the "Forgot password?" page.', 403, null, true)
        }
      },
    ],
    beforeChange: [
      async ({ data, operation, originalDoc, req }) => {
        if (operation !== 'create') {
          // Payload takes the password out before afterChange runs.
          if (data.password) newPasswords(req).add(originalDoc.id)
          const after = { ...originalDoc, ...data }
          const wasAdmin = isAdmin({ req: { user: originalDoc } })
          if (req.user && wasAdmin && !isAdmin({ req: { user: after } })) {
            if (!(await anotherAdmin(req, originalDoc.id))) {
              const path = after.disabled ? 'disabled' : 'role'
              throw new ValidationError({ errors: [{ message: onlyAdmin, path }] })
            }
          }
          const switched = Boolean(after.disabled) !== Boolean(originalDoc.disabled)
          return {
            ...data,
            ...(switched && { disabledAt: after.disabled ? new Date().toISOString() : null }),
            // A password link sent before any of these must not open the account afterwards.
            ...((data.password || switched || after.email !== originalDoc.email) && {
              resetPasswordToken: null,
              resetPasswordExpiration: null,
            }),
          }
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
    afterChange: [
      // The tick box beside a new password. In the same transaction, so both happen or neither.
      async ({ doc: { id }, operation, previousDoc, req }) => {
        const doc = await wholeUser(req, id)
        await auditChange(req, doc, operation === 'create' ? null : (previousDoc as Doc))
        if (operation === 'update' && req.query?.signOutApps === 'true') {
          await signOutApps(req, doc.id)
          if (req.user) {
            const args = { user: doc.email, userId: doc.id }
            await audit(req, req.user, { kind: 'admin_action', tool: 'sign_out_apps', args })
          }
        }
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if (req.user && !(await anotherAdmin(req, id))) {
          throw new APIError(onlyAdmin, 400, null, true)
        }
        deletedEmails(req).set(id, (await wholeUser(req, id)).email)
        await lock(req, `tokens-${id}`)
        // Their AI apps and notifications stop working. These rows can't exist without a user.
        for (const collection of ['oauth-codes', 'oauth-tokens', 'push-subscriptions'] as const) {
          await req.payload.delete({ collection, where: { user: { equals: id } }, req })
        }
      },
    ],
    afterDelete: [
      async ({ id, req }) => {
        if (!req.user) return
        const args = { user: deletedEmails(req).get(id), userId: id }
        // An admin who deletes their own account leaves only the email.
        const gone = req.user.id === id
        await audit(req, req.user, { kind: 'admin_action', tool: 'delete_user', args }, gone)
      },
    ],
    // `context.app` is the AI app they are signing in to.
    afterLogin: [
      ({ req, user }) =>
        !req.context.byEmail && // `resetPassword` writes its own entry
        !req.context.onlyCheck && // someone changing their password, see `changePassword`
        audit(req, user, {
          kind: 'sign_in',
          tool: 'sign_in',
          ...(typeof req.context.app === 'string' && { clientName: req.context.app }),
        }),
    ],
    // Runs after the password check, so it never tells a stranger that an account exists.
    beforeLogin: [
      ({ req, user }) => {
        for (const [key] of limits(req, user.email)) forgive(key) // only failures count
        if (user.disabled) {
          throw new APIError('This account is disabled, ask your admin.', 403, null, true)
        }
        // Users sign in on our own pages, which go through the Local API. The API is for admins.
        if (req.payloadAPI === 'REST' && user.role !== 'admin') {
          throw new APIError('Only admins can use the API.', 403, null, true)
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
    properties('umamiProperties', 'umami-properties'),
  ],
}
