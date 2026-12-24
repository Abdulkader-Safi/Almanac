import config from '@payload-config'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { isAdmin } from '@/access/isAdmin'

/** The signed-in, enabled admin or user, or null. Reads the user row, once per request. */
export const getUser = cache(async () => {
  // Before Payload starts: this tells Next not to prerender, and the image build has no secret.
  const requestHeaders = await headers()
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: requestHeaders })
  return user && !user.disabled ? user : null
})

/**
 * First line of a page or server action that users can open too. It says who is asking, not what
 * they may see: anything about a property also goes through `canSee`.
 */
export async function requireUser() {
  return (await getUser()) ?? redirect('/admin/sign-in')
}

/**
 * First line of every other page and server action. A user goes to their properties. The layout checks
 * the account too, but layouts don't run again when someone moves between pages, so the layout alone
 * is not a guard.
 */
export async function requireAdmin() {
  const user = await requireUser()
  if (isAdmin({ req: { user } })) return user
  const first = (['gsc', 'ga4', 'umami'] as const).find((one) => user[`${one}Properties`]?.length)
  redirect(`/admin/${first ?? 'gsc'}`)
}
