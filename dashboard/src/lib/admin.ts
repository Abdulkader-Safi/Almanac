import config from '@payload-config'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { isAdmin } from '@/access/isAdmin'

/** The signed-in, enabled admin, or null. Reads the user row, once per request. */
export const getAdmin = cache(async () => {
  // Before Payload starts: this tells Next not to prerender, and the image build has no secret.
  const requestHeaders = await headers()
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: requestHeaders })
  return user && isAdmin({ req: { user } }) ? user : null
})

/**
 * First line of every admin page and server action. The layout calls it too, but layouts don't run
 * again when someone moves between pages, so the layout alone is not a guard.
 */
export async function requireAdmin() {
  return (await getAdmin()) ?? redirect('/admin/sign-in')
}
