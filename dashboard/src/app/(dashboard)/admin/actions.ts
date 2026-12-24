'use server'

import config from '@payload-config'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import {
  createLocalReq,
  getPayload,
  logoutOperation,
  registerFirstUserOperation,
  type ValidationError,
} from 'payload'

import { getUser, requireAdmin, requireUser } from '@/lib/admin'
import { mailOn, mailProblem, sendTest } from '@/lib/mail'
import { passwordLogin, type Problem } from '@/lib/passwordLogin'
import { removeDevices } from '@/lib/push'
import { startSession } from '@/lib/session'

export type SignInState = {
  problem?: Problem
  email?: string
  keep?: boolean
}

export type CreateAdminState = {
  errors?: Record<string, string>
  name?: string
  email?: string
}

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

// Not instanceof: the production build bundles Payload more than once, so the class can differ.
const nameOf = (error: unknown) => (error instanceof Error ? error.name : '')

/** Set here and not by the page: Safari forgets a page's own cookies after a week. */
export async function setTheme(dark: boolean) {
  await requireUser()
  ;(await cookies()).set('theme', dark ? 'dark' : 'light', {
    maxAge: 60 * 60 * 24 * 365,
    httpOnly: true,
    sameSite: 'lax',
  })
}

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const payload = await getPayload({ config })
  const keep = form.get('keep') === 'on'
  const result = await passwordLogin(payload, form)
  if ('problem' in result) return { ...result, keep }
  await startSession(payload, result.token!, keep)
  redirect('/admin') // a user goes on to their properties from there
}

export async function createFirstAdmin(
  _: CreateAdminState,
  form: FormData,
): Promise<CreateAdminState> {
  const payload = await getPayload({ config })
  const data = {
    name: text(form, 'name'),
    email: text(form, 'email'),
    password: text(form, 'password'),
  }
  try {
    // Refuses when any user exists. The users hook sets the admin role.
    const { token } = await registerFirstUserOperation({
      collection: payload.collections.users,
      data: { ...data, role: 'admin' },
      req: await createLocalReq({}, payload),
    })
    if (token) await startSession(payload, token, true)
  } catch (error) {
    if (nameOf(error) === 'ValidationError') {
      const { errors: list } = (error as ValidationError).data
      const errors = Object.fromEntries(list.map((e) => [e.path, e.message]))
      return { errors, name: data.name, email: data.email }
    }
    if (nameOf(error) !== 'Forbidden') throw error
  }
  redirect('/admin')
}

/** `endpoint` is this device's address for notifications, if they are on. */
export async function signOut(endpoint?: string) {
  const user = await getUser()
  const payload = await getPayload({ config })
  if (user) {
    if (endpoint) await removeDevices({ payload }, user.id, String(endpoint))
    await logoutOperation({
      collection: payload.collections.users,
      req: await createLocalReq({ user }, payload),
    })
  }
  ;(await cookies()).delete(`${payload.config.cookiePrefix}-token`)
  redirect('/admin/sign-in?signed-out')
}

export type PasswordState = { problem?: Problem; error?: string; done?: boolean }

/** Someone's own password. The current one is asked for, so an open browser alone isn't enough. */
export async function changePassword(_: PasswordState, form: FormData): Promise<PasswordState> {
  const user = await requireUser()
  const payload = await getPayload({ config })
  const password = text(form, 'password')
  if (!password.trim()) return { error: 'Choose a password.' }
  // The same check as signing in, so wrong guesses count against the same limit.
  const check = new FormData()
  check.set('email', user.email)
  check.set('password', text(form, 'current'))
  const result = await passwordLogin(payload, check, { onlyCheck: true })
  if ('problem' in result) return { problem: result.problem }
  try {
    // Ends their other sessions, writes the audit log and sends the email, like a change by an admin.
    await payload.update({
      collection: 'users',
      id: user.id,
      data: { password },
      user,
      req: { query: form.get('apps') === 'on' ? { signOutApps: 'true' } : {} },
    })
  } catch (error) {
    if (nameOf(error) !== 'ValidationError') throw error
    return { error: (error as ValidationError).data.errors[0]?.message ?? 'Choose another one.' }
  }
  return { done: true }
}

/** Sends a test to the admin who asks. Answers with what went wrong, or null. */
export async function sendTestEmail() {
  const { email } = await requireAdmin()
  if (!mailOn()) return "Email isn't set up. Add the SMTP settings to .env and start Almanac again."
  try {
    await sendTest(await getPayload({ config }), email)
    return null
  } catch (error) {
    return mailProblem(error)
  }
}
