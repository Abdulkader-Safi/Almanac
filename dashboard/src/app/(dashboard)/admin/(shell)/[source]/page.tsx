import config from '@payload-config'
import { Activity, Search } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { isAdmin } from '@/access/isAdmin'
import { Page } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { requireUser } from '@/lib/admin'

import { connectHref } from '../connections/shared'
import { Polling } from './actions'
import { isSource, loadRows, titles } from './data'
import { PropertyList } from './list'

type Props = { params: Promise<{ source: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { source } = await params
  return { title: isSource(source) ? titles[source] : undefined }
}

export default async function PropertiesPage({ params }: Props) {
  const user = await requireUser()
  const admin = isAdmin({ req: { user } })
  const { source } = await params
  if (!isSource(source)) notFound()
  const { rows, busy } = await loadRows(await getPayload({ config }), source, user)

  return (
    <Page title={titles[source]}>
      {busy && <Polling />}
      {rows.length ? (
        <PropertyList source={source} properties={rows} admin={admin} />
      ) : (
        <Card>
          <EmptyState
            icon={source === 'gsc' ? Search : Activity}
            title={`No ${source === 'gsc' ? 'Search Console' : 'GA4'} properties yet`}
            action={
              admin && (
                <Button asChild>
                  <a href={connectHref()}>Connect Google account</a>
                </Button>
              )
            }
          >
            {admin
              ? 'Connect a Google account and they show up here.'
              : 'Your admin can assign one to you.'}
          </EmptyState>
        </Card>
      )}
    </Page>
  )
}
