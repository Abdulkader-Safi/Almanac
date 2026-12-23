import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'

import { audit } from './audit'
import { mailOn, tellPasswordChanged, trySend } from './mail'
import { hash } from './oauth/authorize'
import { signOutApps } from './oauth/tokens'
import { publicUrl } from './publicUrl'
import { removeDevices } from './push'

const HOUR = 3_600_000
const collection = 'users'

/** Emails a link, if an enabled account has this email. Call it after answering: it takes longer then. */
export async function emailResetLink(payload: Payload, email: string) {
  if (!mailOn()) return
  const { docs } = await payload.find({
    collection,
    where: { email: { equals: email.trim().toLowerCase() }, disabled: { not_equals: true } },
    limit: 1,
    depth: 0,
  })
  const user = docs[0]
  if (!user) return
  const token = await payload.forgotPassword({
    collection,
    data: { email: user.email },
    disableEmail: true,
    expiration: HOUR,
    context: { byEmail: true },
  })
  if (!token) return
  // Payload saves the token as it is. Only its hash may stay, like every other token here.
  await payload.db.updateOne({
    collection,
    id: user.id,
    data: { resetPasswordToken: hash(token) },
    returning: false,
  })
  await trySend(payload, user.email, {
    name: 'reset-password',
    data: {
      name: user.name,
      email: user.email,
      resetUrl: publicUrl(`/reset-password?token=${token}`),
      expiresIn: '1 hour',
    },
  })
}

export async function linkWorks(payload: Payload, token: string) {
  const { totalDocs } = await payload.count({
    collection,
    where: {
      resetPasswordToken: { equals: hash(token) },
      resetPasswordExpiration: { greater_than: new Date().toISOString() },
      disabled: { not_equals: true },
    },
  })
  return totalDocs > 0
}

/**
 * Sets the password and ends every dashboard session. Throws Payload's `ValidationError` for a bad
 * password and `APIError` for a link that is used, too old or made up.
 */
export async function resetPassword(
  payload: Payload,
  { token, password, apps }: { token: string; password: string; apps: boolean },
) {
  const req = await createLocalReq({ context: { byEmail: true } }, payload)
  await initTransaction(req)
  try {
    const result = await payload.resetPassword({
      collection,
      data: { token: hash(token), password },
      overrideAccess: true,
      req,
    })
    const user = result.user as unknown as { id: number; email: string; name: string; role: string }
    const args = { user: user.email, userId: user.id }
    await audit(req, user, { kind: 'admin_action', tool: 'reset_password', args })
    await removeDevices({ payload, req }, user.id)
    if (apps) {
      await signOutApps(req, user.id)
      await audit(req, user, { kind: 'admin_action', tool: 'sign_out_apps', args })
    }
    await commitTransaction(req)
    void tellPasswordChanged(payload, user)
    return { token: result.token!, admin: user.role === 'admin' }
  } catch (error) {
    await killTransaction(req)
    throw error
  }
}
