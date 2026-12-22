'use server'

import config from '@payload-config'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import {
  createLocalReq,
  getPayload,
  logoutOperation,
  registerFirstUserOperation,
  type Payload,
  type ValidationError,
} from 'payload'

import { getAdmin } from '@/lib/admin'
import { passwordLogin, type Problem } from '@/lib/passwordLogin'

export type SignInState = {
  problem?: Problem | 'not-admin'
  email?: string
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

async function startSession(payload: Payload, token: string) {
  const { cookies: options, tokenExpiration } = payload.collections.users.config.auth
  ;(await cookies()).set(`${payload.config.cookiePrefix}-token`, token, {
    httpOnly: true,
    maxAge: tokenExpiration,
    path: '/',
    sameSite: 'lax',
    secure: Boolean(options.secure),
  })
}

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const payload = await getPayload({ config })
  const result = await passwordLogin(payload, form)
  if ('problem' in result) return result
  const { email, token, user } = result
  if (user.role !== 'admin' || !token) return { problem: 'not-admin', email }
  await startSession(payload, token)
  redirect('/admin')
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
    if (token) await startSession(payload, token)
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

export async function signOut() {
  const user = await getAdmin()
  const payload = await getPayload({ config })
  if (user) {
    await logoutOperation({
      collection: payload.collections.users,
      req: await createLocalReq({ user }, payload),
    })
  }
  ;(await cookies()).delete(`${payload.config.cookiePrefix}-token`)
  redirect('/admin/sign-in')
}
