import config from '@payload-config'
import { getPayload, type CollectionSlug } from 'payload'
import type { ReactNode } from 'react'

import { Sidebar } from '@/components/shell/sidebar'
import { ToastProvider } from '@/components/ui/toast'
import { requireAdmin } from '@/lib/admin'

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin()
  const payload = await getPayload({ config })
  const count = async (collection: CollectionSlug) =>
    (await payload.count({ collection })).totalDocs
  const [connections, gsc, ga4, users] = await Promise.all([
    count('google-connections'),
    count('gsc-properties'),
    count('ga4-properties'),
    count('users'),
  ])
  const publicUrl = process.env.ALMANAC_PUBLIC_URL || 'http://localhost:3000'

  return (
    <ToastProvider>
      <div className="flex min-h-dvh">
        <Sidebar
          name={admin.name}
          mcpAddress={new URL('/mcp', publicUrl).href}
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
