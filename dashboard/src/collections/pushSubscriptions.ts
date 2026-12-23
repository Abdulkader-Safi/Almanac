import type { CollectionConfig } from 'payload'

const never = () => false

/** A browser or phone where an admin turned notifications on. Only `lib/push.ts` reads and writes these. */
export const PushSubscriptions: CollectionConfig = {
  slug: 'push-subscriptions',
  access: { read: never, create: never, update: never, delete: never },
  fields: [
    { name: 'endpoint', type: 'text', required: true, unique: true },
    { name: 'p256dh', type: 'text', required: true },
    { name: 'auth', type: 'text', required: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
  ],
}
