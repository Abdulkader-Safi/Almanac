import config from '@payload-config'
import { Check, X } from 'lucide-react'
import type { Metadata } from 'next'
import { getPayload } from 'payload'
import type { ReactNode } from 'react'

import { Page } from '@/components/shell/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { CardRow } from '@/components/ui/card-rows'
import { CodeField } from '@/components/ui/code-field'
import { Link } from '@/components/ui/link'
import { Stat } from '@/components/ui/stat'
import { SyncStatus } from '@/components/ui/sync-status'
import { Time } from '@/components/ui/time'
import { nightlyTime } from '@/jobs/nightly'
import { requireAdmin } from '@/lib/admin'
import { publicUrl } from '@/lib/publicUrl'
import { backfillMonths } from '@/lib/sync/runs'

import { Polling } from './[source]/actions'
import { AuditTable } from './audit-log/rows'
import { BrokenServers, ServerBadge } from './connections/servers'
import { NeedsAttention, StatusBadge } from './connections/shared'
import { plural } from './connections/words'
import { loadOverview, type LateRow } from './overview'

export const metadata: Metadata = { title: 'Overview' }

type Overview = Awaited<ReturnType<typeof loadOverview>>
const most = 8

export default async function OverviewPage() {
  const user = await requireAdmin()
  const data = await loadOverview(await getPayload({ config }), user)
  const broken = data.connections.filter((c) => c.status === 'needs_attention')
  const alerts = (
    <>
      {broken.map((c) => (
        <NeedsAttention key={c.id} connection={c} />
      ))}
      <BrokenServers servers={data.servers} />
    </>
  )
  // Nothing to report on until a property is on, so the page says how to get there.
  if (!data.on) {
    return (
      <Page title="Overview">
        {alerts}
        <Setup {...data} />
      </Page>
    )
  }
  return (
    <Page
      title="Overview"
      aside={
        <p className="text-muted-foreground">
          <Time value={new Date().toISOString()} dateOnly />
        </p>
      }
    >
      {data.busy && <Polling />}
      {alerts}
      <Figures {...data} />
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-[min(100%,--spacing(140))] flex-1">
          <NotUpToDate {...data} />
        </div>
        <div className="w-full shrink-0 md:w-100">
          <Connections {...data} />
        </div>
      </div>
      <Card>
        <CardHeader
          title="Latest calls"
          detail={!data.latest.length && 'Nobody has asked anything yet'}
          action={<Small href="/admin/audit-log">Open audit log</Small>}
        />
        {data.latest.length > 0 && (
          <AuditTable
            entries={data.latest}
            size={data.latest.length}
            nameOf={(key) => data.names.get(key) ?? key}
            hrefOf={(id) => `/admin/audit-log?entry=${id}`}
          />
        )}
      </Card>
    </Page>
  )
}

const Small = ({ href, children }: { href: string; children: ReactNode }) => (
  <Button asChild variant="ghost" size="sm">
    <Link href={href}>{children}</Link>
  </Button>
)

function Figures(data: Overview) {
  const { next, time, daily } = nightlyTime()
  const { started, finished, calls } = data
  return (
    <Card>
      <div className="-mr-px -mb-px grid grid-cols-2 xl:grid-cols-4 *:border-r *:border-b">
        <Stat
          label="Synced last night"
          value={`${data.synced} of ${data.on}`}
          note={
            started ? (
              <>
                <Time value={started} />
                {finished && (
                  <>
                    {' '}
                    to <Time value={finished} timeOnly />
                  </>
                )}
              </>
            ) : daily ? (
              `Next at ${time}`
            ) : (
              <>
                Next at <Time value={next.toISOString()} />
              </>
            )
          }
        />
        <Stat label="Properties on" value={data.on} note={`of ${data.shown} Google shows`} />
        <Stat
          label="Users"
          value={data.users}
          note={data.disabled > 0 && `${data.disabled} disabled`}
        />
        <Stat
          label="Answered from history"
          value={calls ? `${Math.floor((100 * data.fromHistory) / calls)}%` : 'No calls'}
          note={
            calls ? `${plural(calls, 'call', 'calls')} in the last 7 days` : 'in the last 7 days'
          }
        />
      </div>
    </Card>
  )
}

function LateState({ row }: { row: LateRow }) {
  if (row.state === 'late') return <Badge tone="warning">Late</Badge>
  if (row.state === 'backfilling') return <SyncStatus status="backfilling" percent={row.percent} />
  return <SyncStatus status={row.state} />
}

function NotUpToDate({ rows, upToDate, synced }: Overview) {
  // A property can be up to date without last night's sync, such as one that was just added.
  const how =
    synced >= upToDate ? 'synced last night' : upToDate === 1 ? 'is up to date' : 'are up to date'
  const others = upToDate === 1 ? 'The other property' : `The other ${upToDate} properties`
  return (
    <Card>
      <CardHeader
        title={rows.length ? 'Not up to date' : 'Everything is up to date'}
        detail={rows.length ? upToDate > 0 && `${others} ${how}` : `${plural(upToDate)} on`}
        action={
          <div className="flex gap-3">
            <Small href="/admin/gsc">All GSC</Small>
            <Small href="/admin/ga4">All GA4</Small>
          </div>
        }
      />
      {rows.slice(0, most).map((row) => (
        <CardRow
          key={row.key}
          href={row.href}
          title={row.title}
          detail={
            <>
              {row.detail}
              {row.lastSyncAt && (
                <>
                  . Last sync <Time value={row.lastSyncAt} dateOnly />
                </>
              )}
            </>
          }
        >
          <LateState row={row} />
        </CardRow>
      ))}
      {rows.length > most && (
        <p className="px-4 py-2.25 text-muted-foreground">
          And {rows.length - most} more in the two lists
        </p>
      )}
    </Card>
  )
}

function Connections({ connections, servers }: Overview) {
  return (
    <Card>
      <CardHeader
        title="Connected accounts"
        action={<Small href="/admin/connections">All</Small>}
      />
      {connections.map((c) => (
        <CardRow
          key={c.id}
          href={`/admin/connections/${c.id}`}
          title={c.email}
          detail={`${c.gsc.length} GSC, ${c.ga4.length} GA4`}
        >
          <StatusBadge connection={c} />
        </CardRow>
      ))}
      {servers.map((one) => (
        <CardRow
          key={`umami-${one.id}`}
          href="/admin/connections"
          title={one.name}
          detail={`${one.properties} Umami`}
        >
          <ServerBadge server={one} />
        </CardRow>
      ))}
    </Card>
  )
}

function Setup({ connections, list }: Overview) {
  const connected = connections.some((c) => c.status !== 'disconnected')
  const steps = [
    {
      title: 'Connect an account',
      body: 'Google for Search Console and Analytics, or your own Umami server.',
      action: <Link href="/admin/connections">Connect accounts</Link>,
    },
    {
      title: 'Turn on properties',
      body: `Each one starts fetching its last ${backfillMonths()} months in the background.`,
      action: <Link href={list}>Choose properties</Link>,
    },
    {
      title: 'Create a user',
      body: 'Set their password and pick the properties they can ask about.',
    },
    {
      title: 'Send them the address and password',
      body: 'They add the address in Claude or ChatGPT and sign in once.',
    },
  ]
  const current = connected ? 1 : 0
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-[min(100%,--spacing(140))] flex-1">
        <Card>
          <CardHeader title="Set up Almanac" detail="Four steps" />
          <ol>
            {steps.map(({ title, body, action }, i) => (
              <li
                key={title}
                aria-current={i === current ? 'step' : undefined}
                className="flex items-center gap-4 border-t px-4 py-3.5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-small font-medium ${
                      i <= current
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input bg-card text-muted-foreground'
                    }`}
                  >
                    {i < current ? <Check aria-label="Done" className="size-3.5" /> : i + 1}
                  </span>
                  <div className="flex flex-col gap-0.5 pt-0.75">
                    <p className="font-semibold">{title}</p>
                    <p className="text-muted-foreground">{body}</p>
                  </div>
                </div>
                {i === current && action && <Button asChild>{action}</Button>}
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <div className="flex w-full shrink-0 md:w-100 flex-col gap-4">
        <Card>
          <CardHeader title="What Google asks you to allow" />
          <ul className="flex flex-col gap-3.5 px-4 pt-1 pb-4">
            {['See your Search Console data', 'See your Google Analytics data'].map((text) => (
              <li key={text} className="flex gap-2.5">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                {text}
              </li>
            ))}
            <li className="flex gap-2.5">
              <X aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              Almanac can&apos;t change, add or delete anything
            </li>
          </ul>
        </Card>
        <Card>
          <CardHeader
            title="Try it yourself first"
            detail="Admins can ask about every property that is on"
          />
          <div className="px-4 pt-1 pb-4">
            <CodeField label="MCP address" value={publicUrl('/mcp')} />
          </div>
        </Card>
      </div>
    </div>
  )
}
