import config from '@payload-config'
import { cookies } from 'next/headers'
import { getPayload, type CollectionSlug, type Where } from 'payload'
import type { ReactNode } from 'react'

import { canSee, type PropertySource } from '@/access/canSee'
import { isAdmin } from '@/access/isAdmin'
import { KeepSession } from '@/components/shell/keep-session'
import { Sidebar } from '@/components/shell/sidebar'
import { ToastProvider } from '@/components/ui/toast'
import { requireUser } from '@/lib/admin'
import { publicUrl } from '@/lib/publicUrl'
import { pushKey } from '@/lib/push'
import { renewalDue } from '@/lib/session'

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const user = await requireUser()
  const admin = isAdmin({ req: { user } })
  const payload = await getPayload({ config })
  const token = (await cookies()).get(`${payload.config.cookiePrefix}-token`)?.value
  const count = async (collection: CollectionSlug, where?: Where) =>
    (await payload.count({ collection, where })).totalDocs
  const properties = (source: PropertySource) =>
    count(`${source}-properties`, admin ? undefined : canSee(user, source))
  // Counts of what a user can't open would tell them how much there is.
  const [google, servers, gsc, ga4, umami, users, key] = await Promise.all([
    admin ? count('google-connections') : 0,
    admin ? count('umami-connections') : 0,
    properties('gsc'),
    properties('ga4'),
    properties('umami'),
    admin ? count('users') : 0,
    admin ? pushKey(payload) : null,
  ])

  return (
    <ToastProvider>
      {renewalDue(token) && <KeepSession />}
      <div className="flex min-h-dvh max-md:pb-[calc(--spacing(14)+env(safe-area-inset-bottom))]">
        <Sidebar
          id={user.id}
          name={user.name}
          admin={admin}
          mcpAddress={publicUrl('/mcp')}
          pushKey={key}
          counts={{
            '/admin/connections': google + servers,
            '/admin/gsc': gsc,
            '/admin/ga4': ga4,
            '/admin/umami': umami,
            '/admin/users': users,
          }}
        />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </ToastProvider>
  )
}
