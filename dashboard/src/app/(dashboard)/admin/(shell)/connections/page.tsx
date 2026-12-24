import config from '@payload-config'
import { KeyRound } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { CoverLink, TwoLines } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Time } from '@/components/ui/time'
import type { ConnectError } from '@/endpoints/google'
import { requireAdmin } from '@/lib/admin'

import { loadUmami } from '../umami/data'
import { ConnectionMenu } from './actions'
import { ConnectAccount } from './connect'
import { loadConnections } from './data'
import { BrokenServers, Servers } from './servers'
import { connectHref, NeedsAttention, StatusBadge } from './shared'
import { kindLabel } from './words'

export const metadata: Metadata = { title: 'Connect accounts' }

const problems: Record<ConnectError, { title: string; body: string }> = {
  cancelled: {
    title: "Google didn't connect",
    body: 'The Google page was closed or declined. Nothing changed.',
  },
  expired: {
    title: "Google didn't connect",
    body: 'The Google page was open for more than 10 minutes, or in another browser. Nothing changed.',
  },
  scopes: {
    title: 'Nothing was allowed on the Google page',
    body: 'Try again and leave both boxes ticked, so Almanac can read Search Console and Analytics.',
  },
  setup: {
    title: "Google sign-in isn't set up",
    body: 'Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env, then restart Almanac.',
  },
  failed: {
    title: "Google didn't connect",
    body: "Google's answer couldn't be used. The reason is in Almanac's log.",
  },
}

const columns: Column[] = [
  { head: 'Account' },
  { head: 'GSC properties', width: 'w-34' },
  { head: 'GA4 properties', width: 'w-34' },
  {
    head: 'Last checked',
    width: 'w-41.5',
    cell: 'font-mono text-small text-muted-foreground',
    first: 'desc',
  },
  { head: 'Status', width: 'w-41.5' },
  { head: 'Actions', width: 'w-13', bare: true },
]

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const user = await requireAdmin()
  const { error } = await searchParams
  const problem = Object.hasOwn(problems, error ?? '') ? problems[error as ConnectError] : null
  const payload = await getPayload({ config })
  const [connections, { servers }] = await Promise.all([
    loadConnections(payload),
    loadUmami(payload, user),
  ])
  const broken = connections.filter((c) => c.status === 'needs_attention')
  return (
    <Page title="Connect accounts" aside={<ConnectAccount />}>
      {problem && (
        <Alert
          tone="warning"
          role="alert"
          title={problem.title}
          action={
            <Button asChild variant="outline" size="sm">
              <a href={connectHref()}>Try again</a>
            </Button>
          }
        >
          {problem.body}
        </Alert>
      )}
      {broken.map((c) => (
        <NeedsAttention key={c.id} connection={c} />
      ))}
      <BrokenServers servers={servers} />
      {!connections.length && !servers.length && (
        <Card>
          <EmptyState icon={KeyRound} title="No accounts connected" action={<ConnectAccount />}>
            Connect Google for Search Console and Analytics, or your own Umami server.
          </EmptyState>
        </Card>
      )}
      {connections.length > 0 && (
        <Card>
          <CardHeader title="Google" detail="Search Console and Analytics" />
          <DataTable
            label="Google"
            className="min-w-240"
            row="h-14"
            size={25}
            columns={columns}
            rows={connections.map((c) => ({
              key: c.id,
              cells: [
                {
                  show: (
                    <div className="flex items-center gap-2">
                      <Avatar name={c.email} />
                      <TwoLines
                        title={<CoverLink href={`/admin/connections/${c.id}`}>{c.email}</CoverLink>}
                        detail={kindLabel(c.kind)}
                      />
                    </div>
                  ),
                  sort: c.email,
                },
                c.gsc.length,
                c.ga4.length,
                {
                  show: c.lastCheckedAt && <Time value={c.lastCheckedAt} />,
                  sort: c.lastCheckedAt,
                },
                { show: <StatusBadge connection={c} />, sort: c.status },
                {
                  show: (
                    <ConnectionMenu
                      connection={{ id: c.id, email: c.email, status: c.status, impact: c.impact }}
                    />
                  ),
                },
              ],
            }))}
          />
        </Card>
      )}
      {servers.length > 0 && <Servers servers={servers} />}
    </Page>
  )
}
