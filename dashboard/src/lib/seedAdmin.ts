import type { Payload } from 'payload'

/**
 * Creates the first admin from .env when Almanac starts on an empty database, so nobody else can
 * claim a fresh install. Does nothing once a user exists, so later changes to .env have no effect.
 */
export async function seedAdmin(payload: Payload) {
  const email = process.env.ALMANAC_ADMIN_EMAIL
  const password = process.env.ALMANAC_ADMIN_PASSWORD
  if (!email && !password) return
  if ((await payload.count({ collection: 'users' })).totalDocs > 0) return
  if (!email || !password) {
    throw new Error('Set both ALMANAC_ADMIN_EMAIL and ALMANAC_ADMIN_PASSWORD, or neither.')
  }
  const name = process.env.ALMANAC_ADMIN_NAME || 'Admin'
  await payload.create({ collection: 'users', data: { name, email, password, role: 'admin' } })
  payload.logger.info('Created the first admin from .env')
}
