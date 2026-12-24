import config from '@payload-config'
import { ChartColumn } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { isAdmin } from '@/access/isAdmin'
import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Time } from '@/components/ui/time'
import { requireUser } from '@/lib/admin'

import { ConnectUmami, NewKey, ServerMenu } from './actions'
import { loadUmami } from './data'
import { UmamiList } from './list'

export const metadata: Metadata = { title: 'Umami' }

const columns: Column[] = [
  { head: 'Server' },
  { head: 'Properties', width: 'w-28', right: true },
  {
    head: 'Last checked',
    width: 'w-41.5',
    cell: 'font-mono text-small text-muted-foreground',
    first: 'desc',
  },
  { head: 'Status', width: 'w-41.5' },
  { head: 'Actions', width: 'w-13', bare: true },
]

export default async function UmamiPage() {
  const user = await requireUser()
  const admin = isAdmin({ req: { user } })
  const { servers, rows } = await loadUmami(await getPayload({ config }), user)

  return (
    <Page title="Umami" aside={admin && servers.length > 0 && <ConnectUmami />}>
      {servers.map(
        (one) =>
          one.lastError && (
            <Alert
              key={one.id}
              tone="destructive"
              title={`${one.name} needs attention`}
              action={<NewKey server={one} />}
            >
              {one.lastError} Its numbers can&apos;t be read until this works again.
            </Alert>
          ),
      )}
      {servers.length > 0 && (
        <Card>
          <CardHeader title="Servers" detail="Checked every hour, also for new properties" />
          <DataTable
            label="Servers"
            className="min-w-190"
            row="h-14"
            size={25}
            columns={columns}
            rows={servers.map((one) => ({
              key: one.id,
              cells: [
                {
                  show: <TwoLines title={one.name} detail={one.url.replace(/^https?:\/\//, '')} />,
                  sort: one.name,
                },
                one.properties,
                {
                  show: one.lastCheckedAt && <Time value={one.lastCheckedAt} />,
                  sort: one.lastCheckedAt,
                },
                {
                  show: one.lastError ? (
                    <Badge tone="destructive">Needs attention</Badge>
                  ) : (
                    <Badge tone="success">Connected</Badge>
                  ),
                  sort: one.lastError ? 0 : 1,
                },
                { show: <ServerMenu server={one} /> },
              ],
            }))}
          />
        </Card>
      )}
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
