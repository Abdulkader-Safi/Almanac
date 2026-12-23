import config from '@payload-config'
import { cookies } from 'next/headers'
import { getPayload, type CollectionSlug } from 'payload'
import type { ReactNode } from 'react'

import { KeepSession } from '@/components/shell/keep-session'
import { Sidebar } from '@/components/shell/sidebar'
import { ToastProvider } from '@/components/ui/toast'
import { requireAdmin } from '@/lib/admin'
import { publicUrl } from '@/lib/publicUrl'
import { pushKey } from '@/lib/push'
import { renewalDue } from '@/lib/session'

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin()
  const payload = await getPayload({ config })
  const token = (await cookies()).get(`${payload.config.cookiePrefix}-token`)?.value
  const count = async (collection: CollectionSlug) =>
    (await payload.count({ collection })).totalDocs
  const [connections, gsc, ga4, users, key] = await Promise.all([
    count('google-connections'),
    count('gsc-properties'),
    count('ga4-properties'),
    count('users'),
    pushKey(payload),
  ])

  return (
    <ToastProvider>
      {renewalDue(token) && <KeepSession />}
      <div className="flex min-h-dvh max-md:pb-[calc(--spacing(14)+env(safe-area-inset-bottom))]">
        <Sidebar
          id={admin.id}
          name={admin.name}
          mcpAddress={publicUrl('/mcp')}
          pushKey={key}
          counts={{
            '/admin/connections': connections,
            '/admin/gsc': gsc,
            '/admin/ga4': ga4,
            '/admin/users': users,
          }}
        />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </ToastProvider>
  )
}
