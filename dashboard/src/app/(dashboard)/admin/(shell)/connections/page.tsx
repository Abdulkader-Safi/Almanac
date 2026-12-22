import config from '@payload-config'
import { KeyRound } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'

import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { EmptyState } from '@/components/ui/empty-state'
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
import { Time } from '@/components/ui/time'
import type { ConnectError } from '@/endpoints/google'
import { requireAdmin } from '@/lib/admin'

import { AddServiceAccount, ConnectionMenu } from './actions'
import { loadConnections } from './data'
import { connectHref, Reconnect, StatusBadge, WhatEnded } from './shared'
import { kindLabel, plural } from './words'

export const metadata: Metadata = { title: 'Google connections' }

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

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  await requireAdmin()
  const { error } = await searchParams
  const problem = Object.hasOwn(problems, error ?? '') ? problems[error as ConnectError] : null
  const connections = await loadConnections(await getPayload({ config }))
  const broken = connections.filter((c) => c.status === 'needs_attention')
  const connect = (
    <Button asChild>
      <a href={connectHref()}>Connect Google account</a>
    </Button>
  )

  return (
    <Page
      title="Google connections"
      aside={
        <>
          <AddServiceAccount variant="outline" />
          {connect}
        </>
      }
    >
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
      {broken.map((c) => {
        const stopped = [...c.gsc, ...c.ga4].filter((p) => p.enabled && !p.working).length
        return (
          <Alert
            key={c.id}
            tone="destructive"
            title={`${c.email} needs attention`}
            action={<Reconnect connection={c} variant="outline" size="sm" />}
          >
            <WhatEnded connection={c} />.
            {stopped > 0 &&
              ` Its ${plural(stopped, 'enabled property answers', 'enabled properties answer')} from history and ${stopped === 1 ? "doesn't" : "don't"} sync.`}
          </Alert>
        )
      })}
      <Card>
        {connections.length === 0 ? (
          <EmptyState icon={KeyRound} title="No Google accounts connected" action={connect}>
            Connect one to see your properties.
          </EmptyState>
        ) : (
          <Table className="min-w-240">
            <TableHead>
              <Th>Account</Th>
              <Th className="w-34">GSC properties</Th>
              <Th className="w-34">GA4 properties</Th>
              <Th className="w-41.5">Last checked</Th>
              <Th className="w-41.5">Status</Th>
              <Th className="w-13">
                <span className="sr-only">Actions</span>
              </Th>
            </TableHead>
            <tbody>
              {connections.map((c) => (
                <Tr key={c.id} className="h-14">
                  <Td>
                    <div className="flex items-center gap-2">
                      <Avatar name={c.email} />
                      <TwoLines
                        title={
                          <Link
                            href={`/admin/connections/${c.id}`}
                            className="after:absolute after:inset-0 focus-visible:outline-hidden focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
                          >
                            {c.email}
                          </Link>
                        }
                        detail={kindLabel(c.kind)}
                      />
                    </div>
                  </Td>
                  <Td>{c.gsc.length}</Td>
                  <Td>{c.ga4.length}</Td>
                  <Td className="font-mono text-small text-muted-foreground">
                    {c.lastCheckedAt && <Time value={c.lastCheckedAt} />}
                  </Td>
                  <Td>
                    <StatusBadge connection={c} />
                  </Td>
                  <Td>
                    <ConnectionMenu
                      connection={{ id: c.id, email: c.email, status: c.status, impact: c.impact }}
                    />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </Page>
  )
}
