import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { Clock } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload, type Payload } from 'payload'
import { cache, type ReactNode } from 'react'

import { canSee } from '@/access/canSee'
import { isAdmin } from '@/access/isAdmin'
import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { CardRow, DetailRow } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Link } from '@/components/ui/link'
import { Progress } from '@/components/ui/progress'
import { SyncStatus } from '@/components/ui/sync-status'
import { Time } from '@/components/ui/time'
import { inSyncZone, nightlyTime } from '@/jobs/nightly'
import { requireUser } from '@/lib/admin'
import { dateIn, lastMonth } from '@/lib/dates'
import {
  GA4_TOKENS,
  GA4_TOKENS_HOUR,
  ga4SyncBudget,
  quotaReset,
  tokensUsed,
} from '@/lib/google/limiter'
import {
  active,
  backfillMonths,
  resyncLimits,
  zoneOf,
  type Property,
  type Source,
} from '@/lib/sync/runs'
import type { SyncRun, User } from '@/payload-types'

import { permissionOf } from '../../connections/data'
import { Reconnect } from '../../connections/shared'
import { kindLabel, plural } from '../../connections/words'
import { kinds } from '../../users/data'
import { Polling, PropertySwitch, ResyncButton, RetryButton } from '../actions'
import {
  canAsk,
  historyOf,
  isSource,
  loadAround,
  monthsDone,
  nameOf,
  stateOf,
  titles,
} from '../data'
import { AnalyticsView } from './analytics'
import { loadAnalyticsData } from './analytics-data'
import { SearchView } from './search'
import { loadSearchData } from './search-data'

type Around = Awaited<ReturnType<typeof loadAround>>
type Props = {
  params: Promise<{ source: string; id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** Once per request: the title of the page asks for it too. */
const find = cache(async (source: string, id: string) => {
  if (!isSource(source) || !/^\d{1,9}$/.test(id)) notFound()
  const user = await requireUser()
  const admin = isAdmin({ req: { user } })
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: `${source}-properties`,
    // Someone else's property is as missing as one that never existed.
    where: { and: [{ id: { equals: Number(id) } }, admin ? {} : canSee(user, source)] },
    limit: 1,
    depth: 0,
  })
  const property = docs[0] as Property | undefined
  if (!property) notFound()
  return { payload, source, property, admin }
})

async function load({ params }: Pick<Props, 'params'>) {
  await requireUser() // before the address is looked at, so nobody learns more from it signed out
  const { source, id } = await params
  return find(source, id)
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: nameOf((await load(props)).property) }
}

export default async function PropertyPage(props: Props) {
  const { payload, source, property, admin } = await load(props)
  const path = `/admin/${source}/${property.id}`
  const { view, days, type } = await props.searchParams
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
  // The sync has nothing to do with the numbers, so each view loads only its own.
  const asked = { days: text(days), type: text(type) }
  if (!admin) return <Numbers {...{ payload, source, property, path, asked }} />
  const mine = { source: { equals: source }, propertyRef: { equals: property.id } }
  const [search, analytics, around, { docs: runs }] = await Promise.all([
    'siteUrl' in property && view !== 'sync' ? loadSearchData(payload, property, asked) : null,
    'propertyId' in property && view !== 'sync'
      ? loadAnalyticsData(payload, property, asked)
      : null,
    loadAround(payload, source),
    payload.find({ collection: 'sync-runs', where: mine, sort: '-id', pagination: false }),
  ])
  const showData = Boolean(search ?? analytics) || view === 'data'
  // Coverage knows how many rows each date has, so the big tables stay out of it.
  const saved = showData
    ? null
    : await payload.db.drizzle.execute(sql`
        select coalesce(sum(row_count), 0)::int as rows from coverage
        where source = ${source} and property_ref = ${property.id}`)
  const unfinished = runs.filter((run) => active.includes(run.status))
  const state = stateOf(property, unfinished)
  const backfill = unfinished.find((run) => run.kind === 'backfill')
  const paused = unfinished.find((run) => run.status === 'paused_quota')
  const name = nameOf(property)
  const today = dateIn(zoneOf(property))

  let badge: ReactNode = null
  if (state === 'backfilling')
    badge = <Badge tone="info">Backfill {backfill?.progress ?? 0}%</Badge>
  else if (state === 'synced') {
    badge = (
      <Badge tone="success">
        Synced <Time value={property.lastSyncAt!} />
      </Badge>
    )
  } else badge = <SyncStatus status={state} />

  return (
    <Page
      title={name}
      parent={{ href: `/admin/${source}`, label: titles[source] }}
      badge={badge}
      aside={
        state === 'failed' ? (
          <RetryButton source={source} id={property.id} />
        ) : (
          state === 'synced' && (
            <ResyncButton
              source={source}
              id={property.id}
              name={name}
              limits={resyncLimits(property)}
              initial={lastMonth(today)}
            />
          )
        )
      }
    >
      {unfinished.length > 0 && !showData && <Polling />}
      {state === 'failed' && <Failed property={property} {...around} />}
      {paused && <Paused run={paused} />}
      {backfill && backfill.status !== 'queued' && <Backfill run={backfill} />}
      <nav aria-label="Views of this property" className="flex gap-5 border-b">
        <View href={`${path}?view=data`} on={showData}>
          {source === 'gsc' ? 'Search data' : 'Analytics data'}
        </View>
        <View href={`${path}?view=sync`} on={!showData}>
          Sync and access
        </View>
      </nav>
      {showData && source === 'gsc' && <SearchView data={search} path={path} siteUrl={name} />}
      {showData && source === 'ga4' && <AnalyticsView data={analytics} path={path} />}
      {!showData && (
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-w-[min(100%,--spacing(140))] flex-1 flex-col gap-4">
            <Card>
              <CardHeader
                title="Sync this property"
                detail={property.enabled ? <Schedule /> : 'Off. Nothing is fetched.'}
                action={
                  <PropertySwitch
                    source={source}
                    id={property.id}
                    name={name}
                    enabled={property.enabled}
                  />
                }
              />
            </Card>
            <Runs runs={runs} on={property.enabled} />
          </div>
          <div className="flex w-full shrink-0 md:w-90 flex-col gap-4">
            <Details property={property} state={state} rows={Number(saved?.rows[0].rows)} />
            <ReadThrough property={property} {...around} />
            {source === 'ga4' && property.enabled && (
              <Tokens used={await tokensUsed(payload, property.id)} paused={Boolean(paused)} />
            )}
            {property.enabled && <WhoCanAsk users={canAsk(around.users, property)} />}
          </div>
        </div>
      )}
    </Page>
  )
}

/** What a user gets: the saved numbers, without the sync, the connections and who else can ask. */
async function Numbers({
  payload,
  source,
  property,
  path,
  asked,
}: {
  payload: Payload
  source: Source
  property: Property
  path: string
  asked: { days?: string; type?: string }
}) {
  const { lastSyncAt } = property
  return (
    <Page
      title={nameOf(property)}
      parent={{ href: `/admin/${source}`, label: titles[source] }}
      badge={
        lastSyncAt && (
          <Badge>
            Updated <Time value={lastSyncAt} />
          </Badge>
        )
      }
    >
      {'siteUrl' in property ? (
        <SearchView
          data={await loadSearchData(payload, property, asked)}
          path={path}
          siteUrl={nameOf(property)}
        />
      ) : (
        <AnalyticsView data={await loadAnalyticsData(payload, property, asked)} path={path} />
      )}
    </Page>
  )
}

const View = ({ href, on, children }: { href: string; on: boolean; children: ReactNode }) => (
  <Link
    href={href}
    aria-current={on ? 'page' : undefined}
    className="-mb-px flex h-9 items-center border-b-2 border-transparent px-0.5 font-medium text-muted-foreground hover:text-foreground aria-[current]:border-primary aria-[current]:text-foreground"
  >
    {children}
  </Link>
)

function Schedule() {
  const { daily, next, time } = nightlyTime()
  return daily ? (
    `Every night at ${time}, plus new days when someone asks`
  ) : (
    <>
      Next at <Time value={next.toISOString()} />, plus new days when someone asks
    </>
  )
}

/** The login that broke is the thing to fix. Without one, the saved error says what happened. */
function Failed({ property, connections }: { property: Property } & Around) {
  const { lastSyncAt, historyTo, lastError, activeConnection, access } = property
  const readers = connections.filter((c) => access?.some((a) => a.connection === c.id))
  const broken = !activeConnection && readers.find((c) => c.status === 'needs_attention')
  let reason = lastError ?? 'The last sync failed.'
  if (broken) reason = `${broken.email} can't sign in to Google.`
  else if (!activeConnection) reason = 'No connected Google account can read this property.'
  return (
    <Alert
      tone="destructive"
      title={
        lastSyncAt ? (
          <>
            Not synced since <Time value={lastSyncAt} dateOnly />
          </>
        ) : (
          'Not synced yet'
        )
      }
      action={
        broken ? (
          <Reconnect connection={broken} variant="outline" size="sm" />
        ) : (
          !activeConnection && (
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/connections">Google connections</Link>
            </Button>
          )
        )
      }
    >
      {reason}
      {historyTo &&
        ` Users get answers up to ${historyTo}, with a note when newer days are missing.`}
    </Alert>
  )
}

const kindNames = { backfill: 'Backfill', nightly: 'Nightly', resync: 'Re-sync' }

function Paused({ run }: { run: SyncRun }) {
  const reason = run.error?.replace(/, try again .*/, '.') ?? "Google's limit is used up."
  return (
    <Alert
      tone="warning"
      title={
        <>
          {kindNames[run.kind]} paused{' '}
          {run.waitUntil && (
            <>
              until <Time value={run.waitUntil} timeOnly />
            </>
          )}
        </>
      }
    >
      {reason} Users can still ask, and saved days still answer.
    </Alert>
  )
}

function Backfill({ run }: { run: SyncRun }) {
  const { all, done } = monthsDone(run)
  return (
    <Card>
      <CardHeader
        title={`Backfill ${run.progress}%`}
        detail={
          done
            ? `${done} of ${all.length} months saved. Users can ask about ${all[done - 1].from} onwards now.`
            : `Starting with the newest of ${plural(all.length, 'month', 'months')}. Users can ask now, new questions go to Google.`
        }
      />
      <div className="px-4 pt-1 pb-4">
        <Progress
          value={run.progress}
          tone={run.status === 'paused_quota' ? 'paused' : 'running'}
          label="Backfill"
          className="h-2 w-full"
        />
      </div>
    </Card>
  )
}

function took(run: SyncRun) {
  const seconds = Math.round((Date.parse(run.finishedAt!) - Date.parse(run.startedAt!)) / 1000)
  if (seconds < 60) return plural(Math.max(seconds, 1), 'second', 'seconds')
  const minutes = Math.round(seconds / 60)
  return minutes < 60
    ? plural(minutes, 'minute', 'minutes')
    : plural(Math.round(minutes / 60), 'hour', 'hours')
}

function Note({ run }: { run: SyncRun }): ReactNode {
  if (run.status === 'failed') return run.error
  if (run.waitUntil) {
    return (
      <>
        {run.status === 'paused_quota' ? 'Goes on' : 'Tries again'} at{' '}
        <Time value={run.waitUntil} timeOnly />
      </>
    )
  }
  if (run.status === 'running' && run.kind === 'backfill') {
    const { all, done } = monthsDone(run)
    const at = Math.min(done, all.length - 1)
    return `Month ${at + 1}, ${all[at].from.slice(0, 7)}`
  }
  if (run.askedBy) return `Asked for by ${(run.askedBy as User).name}`
  if (run.status === 'done' && run.startedAt && run.finishedAt) return `Took ${took(run)}`
  return null
}

const runColumns: Column[] = [
  {
    head: 'Started',
    width: 'w-35',
    cell: 'font-mono text-small text-muted-foreground',
    first: 'desc',
  },
  { head: 'Kind', width: 'w-19', cell: 'font-medium' },
  { head: 'Dates', width: 'w-49', cell: 'font-mono text-small', first: 'desc' },
  { head: 'State' },
  { head: 'Google calls', width: 'w-27', right: true },
]

function Runs({ runs, on }: { runs: SyncRun[]; on: boolean }) {
  const status = (run: SyncRun) => {
    if (run.status === 'running') return <SyncStatus status="backfilling" percent={run.progress} />
    const words = { queued: 'queued', done: 'synced', failed: 'failed', paused_quota: 'paused' }
    return <SyncStatus status={words[run.status] as 'queued' | 'synced' | 'failed' | 'paused'} />
  }
  return (
    <Card>
      <CardHeader title="Sync runs" detail={runs.length > 0 && 'Kept 90 days'} />
      {runs.length ? (
        <DataTable
          label="Sync runs"
          className="min-w-190"
          columns={runColumns}
          rows={runs.map((run) => {
            const started = run.startedAt ?? run.createdAt
            return {
              key: run.id,
              cells: [
                { show: <Time value={started} />, sort: started },
                kindNames[run.kind],
                `${run.dateStart} to ${run.dateEnd}`,
                {
                  show: (
                    <span className="flex items-center gap-2">
                      {status(run)}
                      <span className="min-w-0 truncate text-small text-muted-foreground">
                        <Note run={run} />
                      </span>
                    </span>
                  ),
                  sort: run.status,
                  title: run.error ?? undefined,
                },
                run.googleCalls,
              ],
            }
          })}
        />
      ) : (
        <EmptyState icon={Clock} title="No sync runs">
          {on
            ? 'The first one starts within a minute, when the worker is running.'
            : `Turn the property on to fetch the last ${backfillMonths()} months.`}
        </EmptyState>
      )}
    </Card>
  )
}

function Details({
  property,
  state,
  rows,
}: {
  property: Property
  state: ReturnType<typeof stateOf>
  rows: number
}) {
  const { access, activeConnection, lastSyncAt, enabled } = property
  const used = access?.find((a) => a.connection === activeConnection) ?? access?.[0]
  let last: ReactNode = enabled ? 'Not yet' : 'Never'
  if (state === 'backfilling') last = 'Running now'
  else if (lastSyncAt) last = <Time value={lastSyncAt} />
  const filling = state === 'backfilling' || property.backfillStatus === 'running'
  return (
    <Card>
      <CardHeader title="Details" />
      <dl>
        {'siteUrl' in property ? (
          <DetailRow label="Type">{kinds[property.propertyType]}</DetailRow>
        ) : (
          <>
            <DetailRow label="Property ID">
              {property.propertyId.replace('properties/', '')}
            </DetailRow>
            {property.accountName && <DetailRow label="Account">{property.accountName}</DetailRow>}
            <DetailRow label="Time zone">{property.timeZone ?? 'Not known'}</DetailRow>
            {property.currencyCode && (
              <DetailRow label="Currency">{property.currencyCode}</DetailRow>
            )}
          </>
        )}
        <DetailRow label={filling ? 'History so far' : 'History'}>
          {historyOf(property) ?? (enabled ? 'None yet' : 'None')}
        </DetailRow>
        {(enabled || lastSyncAt) && <DetailRow label="Last sync">{last}</DetailRow>}
        {(enabled || rows > 0) && (
          <DetailRow label="Saved rows">{rows.toLocaleString('en')}</DetailRow>
        )}
        {'siteUrl' in property && (
          <DetailRow label="Permission">{permissionOf(used?.permissionLevel)}</DetailRow>
        )}
      </dl>
    </Card>
  )
}

function ReadThrough({ property, connections }: { property: Property } & Around) {
  const { access, activeConnection, enabled } = property
  const readers = (access ?? [])
    .flatMap((a) => {
      const connection = connections.find((c) => c.id === a.connection)
      return connection ? [{ ...connection, level: a.permissionLevel }] : []
    })
    .sort((a, b) => Number(b.id === activeConnection) - Number(a.id === activeConnection))
  const badge = ({ id, status }: (typeof readers)[number]) => {
    if (status === 'needs_attention') return <Badge tone="destructive">Needs attention</Badge>
    if (status === 'disconnected') return <Badge>Disconnected</Badge>
    if (!enabled) return <Badge>Not in use</Badge>
    return id === activeConnection ? <Badge tone="success">In use</Badge> : <Badge>Fallback</Badge>
  }
  if (!readers.length) return null
  return (
    <Card>
      <CardHeader title="Read through" detail="If the first fails, Almanac uses the next" />
      {readers.map((c) => (
        <CardRow
          key={c.id}
          title={c.email}
          detail={'siteUrl' in property ? permissionOf(c.level) : kindLabel(c.kind)}
        >
          {badge(c)}
        </CardRow>
      ))}
    </Card>
  )
}

function Tokens({
  used: { today, sync, hour },
  paused,
}: {
  used: Awaited<ReturnType<typeof tokensUsed>>
  paused: boolean
}) {
  const number = (n: number) => n.toLocaleString('en')
  const budget = ga4SyncBudget()
  // Google's hourly limit is the one that stops a backfill, as long as sync has some of its day left.
  const hourly = paused && sync < budget
  const [part, whole] = hourly ? [hour, GA4_TOKENS_HOUR] : [today, GA4_TOKENS]
  const { place, time } = inSyncZone(quotaReset())
  return (
    <Card>
      <CardHeader
        title="Google tokens today"
        detail={`Resets at midnight Pacific, ${time} in ${place}`}
      />
      <div className="flex flex-col gap-3.5 px-4 pt-1 pb-4">
        <Progress
          value={Math.min(100, Math.round((part / whole) * 100))}
          label="Google tokens used"
          className="h-2 w-full"
        />
        <p>
          {number(part)} of {number(whole)} used{hourly && ' this hour'}
        </p>
        <p className="text-small text-muted-foreground">
          {hourly
            ? `Sync stops for the day at ${number(budget)} of ${number(GA4_TOKENS)}`
            : `Sync used ${number(sync)} and stops at ${number(budget)}`}
        </p>
      </div>
    </Card>
  )
}

function WhoCanAsk({ users }: { users: User[] }) {
  return (
    <Card>
      <CardHeader title="Who can ask" />
      {users.map((user) => (
        <div key={user.id} className="relative border-b last:border-b-0">
          <CardRow
            title={
              <Link
                href={`/admin/users/${user.id}`}
                className="after:absolute after:inset-0 focus-visible:outline-hidden focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
              >
                {user.name}
              </Link>
            }
            detail={user.email}
          >
            <Badge>User</Badge>
          </CardRow>
        </div>
      ))}
      {!users.length && (
        <p className="px-4 pb-3 text-muted-foreground">
          Only admins. Give it to a user on their page.
        </p>
      )}
    </Card>
  )
}
