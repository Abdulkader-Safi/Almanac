import { LayoutDashboard } from 'lucide-react'
import type { Metadata } from 'next'

import { Page } from '@/components/shell/page'
import { EmptyState } from '@/components/ui/empty-state'
import { requireAdmin } from '@/lib/admin'

export const metadata: Metadata = { title: 'Overview' }

export default async function OverviewPage() {
  await requireAdmin()
  return (
    <Page title="Overview">
      <EmptyState icon={LayoutDashboard} title="Nothing to show yet">
        Sync status and recent calls will show here.
      </EmptyState>
    </Page>
  )
}
