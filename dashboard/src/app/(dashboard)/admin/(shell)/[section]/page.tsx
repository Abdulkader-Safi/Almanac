import { Hammer } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Page } from '@/components/shell/page'
import { EmptyState } from '@/components/ui/empty-state'
import { requireAdmin } from '@/lib/admin'

// ponytail: stands in for pages later milestones add. Each real page takes its own folder and its
// line here goes; delete this file with the last one.
const titles: Record<string, string> = {
  connections: 'Google connections',
  gsc: 'GSC properties',
  ga4: 'GA4 properties',
  users: 'Users',
  'audit-log': 'Audit log',
}

type Props = { params: Promise<{ section: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: titles[(await params).section] }
}

export default async function SectionPage({ params }: Props) {
  await requireAdmin()
  const title = titles[(await params).section]
  if (!title) notFound()
  return (
    <Page title={title}>
      <EmptyState icon={Hammer} title="Not built yet">
        This page comes in a later version.
      </EmptyState>
    </Page>
  )
}
