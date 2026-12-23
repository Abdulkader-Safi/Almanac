import config from '@payload-config'
import { Lock, Search } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Card, CardHeader } from '@/components/ui/card'
import { DetailRow } from '@/components/ui/card-rows'
import { EmptyState } from '@/components/ui/empty-state'
import { Time } from '@/components/ui/time'
import { requireAdmin } from '@/lib/admin'

import { ConnectedToast, DisconnectButton, Properties, RefreshButton } from '../actions'
import { loadConnections, type ConnectionView } from '../data'
import { Reconnect, StatusBadge, WhatEnded } from '../shared'
import { kindLabel } from '../words'

export const metadata: Metadata = { title: 'Google connection' }

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ connected?: string; new?: string }>
}

export default async function ConnectionPage({ params, searchParams }: Props) {
  await requireAdmin()
  const { id } = await params
  const query = await searchParams
  const all = await loadConnections(await getPayload({ config }))
  const connection = all.find((c) => String(c.id) === id)
  if (!connection) notFound()

  const { status, only, email, impact } = connection
  const disconnect = <DisconnectButton connection={{ id: connection.id, email, impact }} />
  return (
    <Page
      title={email}
      parent={{ href: '/admin/connections', label: 'Google connections' }}
      badge={<StatusBadge connection={connection} />}
      aside={
        status === 'disconnected' ? (
          <Reconnect connection={connection} label="Connect again" />
        ) : status === 'needs_attention' || only ? (
          <>
            {disconnect}
            <Reconnect connection={connection} />
          </>
        ) : (
          <>
            <RefreshButton id={connection.id} />
            {disconnect}
          </>
        )
      }
    >
      {/^\d+$/.test(query.connected ?? '') && <ConnectedToast found={Number(query.connected)} />}
      <Notice connection={connection} />
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-[min(100%,--spacing(140))] flex-1 flex-col gap-4">
          {status === 'connected' ? (
            <>
              <Source connection={connection} type="gsc" fresh={query.new} />
              <Source connection={connection} type="ga4" fresh={query.new} />
            </>
          ) : (
            <Stopped connection={connection} />
          )}
        </div>
        <div className="w-full shrink-0 md:w-90">
          <Details connection={connection} />
        </div>
      </div>
    </Page>
  )
}

function Notice({ connection }: { connection: ConnectionView }) {
  const { status, only, kind, lastError, disconnectedAt } = connection
  if (status === 'disconnected') {
    return (
      <Alert
        title={
          <>
            Disconnected{' '}
            {disconnectedAt && (
              <>
                on <Time value={disconnectedAt} />
              </>
            )}
          </>
        }
      >
        The Google key is deleted. History for its properties still answers.
      </Alert>
    )
  }
  if (status === 'needs_attention') {
    return (
      <Alert tone="destructive" title={<WhatEnded connection={connection} />}>
        {kind === 'service_account'
          ? 'The key or the account may be deleted in Google Cloud. Upload a new key to start syncing.'
          : lastError?.startsWith('Google ended')
            ? "Someone removed Almanac's access in the Google account, or it went unused for too long. Reconnect to start syncing."
            : 'Reconnect to start syncing.'}
      </Alert>
    )
  }
  return (
    <>
      {only && (
        <Alert
          tone="warning"
          title={`${only === 'Analytics' ? 'Search Console' : 'Analytics'} wasn't allowed on the Google page`}
        >
          Reconnect and leave both boxes ticked to see {only === 'Analytics' ? 'GSC' : 'GA4'}{' '}
          properties.
        </Alert>
      )}
      {lastError && (
        <Alert tone="warning" title="Some properties couldn't be read">
          {lastError}
        </Alert>
      )}
    </>
  )
}

function Source({
  connection: { only, ...connection },
  type,
  fresh,
}: {
  connection: ConnectionView
  type: 'gsc' | 'ga4'
  fresh?: string
}) {
  const properties = connection[type]
  const title = type === 'gsc' ? 'GSC properties' : 'GA4 properties'
  const google = type === 'gsc' ? 'Search Console' : 'Analytics'
  const refused = only && only !== google
  return (
    <Card>
      {properties.length ? (
        <Properties title={title} properties={properties} fresh={fresh?.split(',')} />
      ) : (
        <>
          <CardHeader title={title} />
          <EmptyState
            icon={refused ? Lock : Search}
            title={refused ? "Google didn't give access" : 'No properties found'}
          >
            {refused
              ? `Nothing from this login can be read in ${google}.`
              : `This account has no properties in ${google} that Almanac can read.`}
          </EmptyState>
        </>
      )}
    </Card>
  )
}

/** For a login that no longer works: both kinds in one list, with what became of them. */
function Stopped({ connection }: { connection: ConnectionView }) {
  const properties = [...connection.gsc, ...connection.ga4]
  const used = properties.filter((p) => p.enabled)
  const stopped = used.filter((p) => !p.working).length
  const moved = used.length - stopped
  const allStopped = stopped > 0 && stopped === properties.length
  if (!properties.length) return null
  return (
    <Card>
      <Properties
        title={
          connection.status === 'needs_attention' && allStopped
            ? 'Properties that stopped syncing'
            : 'Properties read through this account'
        }
        detail={
          allStopped && connection.status === 'needs_attention'
            ? 'History stays, and users still get answers from it.'
            : `${stopped} no longer sync. ${moved} moved to another connection.`
        }
        properties={properties.sort((a, b) => Number(a.working) - Number(b.working))}
      />
    </Card>
  )
}

function Details({ connection }: { connection: ConnectionView }) {
  const { status, only, lastCheckedAt, lastWorkedAt, disconnectedAt } = connection
  const by = (name: string | null, date: string) => (
    <>
      {name && `${name}, `}
      <Time value={date} dateOnly />
    </>
  )
  return (
    <Card>
      <CardHeader title="Details" />
      <dl>
        <DetailRow label="Account">{connection.email}</DetailRow>
        <DetailRow label="Kind">{kindLabel(connection.kind)}</DetailRow>
        {status !== 'disconnected' && (
          <DetailRow label="Reads">{only ?? 'Search Console and Analytics'}, read only</DetailRow>
        )}
        {status === 'connected' && lastCheckedAt && (
          <DetailRow label="Last checked">
            <Time value={lastCheckedAt} />
          </DetailRow>
        )}
        {status === 'needs_attention' && lastWorkedAt && (
          <DetailRow label="Last worked">
            <Time value={lastWorkedAt} />
          </DetailRow>
        )}
        {disconnectedAt && (
          <DetailRow label="Disconnected by">
            {by(connection.disconnectedBy, disconnectedAt)}
          </DetailRow>
        )}
        <DetailRow label="Added by">{by(connection.addedBy, connection.createdAt)}</DetailRow>
      </dl>
    </Card>
  )
}
