import config from '@payload-config'
import { ChartColumn } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { isAdmin } from '@/access/isAdmin'
import { Page } from '@/components/shell/page'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { requireUser } from '@/lib/admin'

import { BrokenServers } from '../connections/servers'
import { ConnectUmami } from './actions'
import { loadUmami } from './data'
import { UmamiList } from './list'

export const metadata: Metadata = { title: 'Umami' }

export default async function UmamiPage() {
  const user = await requireUser()
  const admin = isAdmin({ req: { user } })
  const { servers, rows } = await loadUmami(await getPayload({ config }), user)

  return (
    <Page title="Umami">
      <BrokenServers servers={servers} />
      {rows.length > 0 && (
        <UmamiList properties={rows} servers={servers.map(({ name }) => name)} admin={admin} />
      )}
      {!rows.length && (
        <Card>
          <EmptyState
            icon={ChartColumn}
            title={servers.length ? 'No properties found' : 'No Umami properties yet'}
            action={admin && !servers.length && <ConnectUmami />}
          >
            {!admin
              ? 'Your admin can assign one to you.'
              : servers.length
                ? 'The key can read no website. Use a key of someone who can see them in Umami.'
                : 'Connect your Umami server and its websites show up here.'}
          </EmptyState>
        </Card>
      )}
    </Page>
  )
}
