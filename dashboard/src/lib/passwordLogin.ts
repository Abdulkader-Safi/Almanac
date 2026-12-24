import { headers } from 'next/headers'
import type { Payload } from 'payload'

export type Problem = 'wrong' | 'locked' | 'disabled'

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

/**
 * Checks the `email` and `password` of a sign-in form. The rules are hooks on the users collection.
 * `app` is the AI app they sign in to. `onlyCheck` leaves the sign-in out of the audit log.
 */
export async function passwordLogin(
  payload: Payload,
  form: FormData,
  context: { app?: string; onlyCheck?: boolean } = {},
) {
  const email = text(form, 'email')
  const failed = (problem: Problem) => ({ problem, email })
  try {
    const { token, user } = await payload.login({
      collection: 'users',
      data: { email, password: text(form, 'password') },
      context,
      req: { headers: await headers() }, // for the limit per address
    })
    if (!user) return failed('wrong') // never happens, but the type allows it
    return { email, token, user }
  } catch (error) {
    // Not instanceof: the production build bundles Payload more than once, so the class can differ.
    const name = error instanceof Error ? error.name : ''
    if (name === 'LockedAuth') return failed('locked')
    if (name === 'AuthenticationError' || name === 'ValidationError') return failed('wrong')
    // The only APIError here comes from the beforeLogin hook on users, after the password was right.
    if (name === 'APIError') return failed('disabled')
    throw error
  }
}
