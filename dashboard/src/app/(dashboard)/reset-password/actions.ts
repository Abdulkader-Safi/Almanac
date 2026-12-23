'use server'

import config from '@payload-config'
import { redirect } from 'next/navigation'
import { getPayload, type ValidationError } from 'payload'

import { resetPassword } from '@/lib/resetPassword'
import { startSession } from '@/lib/session'

export type State = { done?: boolean; broken?: boolean; error?: string }

export async function choosePassword(_: State, form: FormData): Promise<State> {
  const payload = await getPayload({ config })
  let result
  try {
    result = await resetPassword(payload, {
      token: String(form.get('token') ?? ''),
      password: String(form.get('password') ?? ''),
      apps: form.get('apps') === 'on',
    })
  } catch (error) {
    // Not instanceof: the production build bundles Payload more than once, so the class can differ.
    const name = error instanceof Error ? error.name : ''
    if (name === 'ValidationError') {
      return { error: (error as ValidationError).data.errors[0]?.message ?? 'Choose another one.' }
    }
    if (name === 'APIError') return { broken: true }
    throw error
  }
  if (!result.admin) return { done: true }
  await startSession(payload, result.token, false)
  redirect('/admin')
}
