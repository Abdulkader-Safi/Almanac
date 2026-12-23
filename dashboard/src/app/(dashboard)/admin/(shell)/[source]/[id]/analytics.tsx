import { ChartLine } from 'lucide-react'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { DataTable } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Time } from '@/components/ui/time'

import { plural } from '../../connections/words'
import type { AnalyticsData, AnalyticsRanking } from './analytics-data'
import { Bars, Missing, moved, Saved } from './cards'
import { Performance, PeriodFilters, RankingCard, type Figure } from './parts'
import { periods } from './period'
import { count, dates, day, hundredths, place, spotsOf, time } from './words'

/** Everything saved about a GA4 property, in the order of the Search Console page. */
export function AnalyticsView({ data, path }: { data: AnalyticsData | null; path: string }) {
  if (!data) {
    return (
      <Card>
        <EmptyState icon={ChartLine} title="No Analytics numbers yet">
          They show up here as soon as the first days are synced.
        </EmptyState>
      </Card>
    )
  }
  const { range, before, compared, missing, length } = data
  const lists = [
    { title: 'Channels', head: 'Channel', note: 'How people got to the site', of: data.channels },
    { title: 'Sources', head: 'Source and medium', note: 'Where they came from', of: data.sources },
    { title: 'Landing pages', head: 'Page', note: 'The first page of a visit', of: data.pages },
  ]
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PeriodFilters path={path} days={String(data.days)} periods={periods} />
        <p className="text-muted-foreground">
          {dates(range, true)}
          {compared
            ? `, compared with ${dates(before, true)}`
            : '. The period before is not fully saved, so nothing is compared'}
        </p>
      </div>
      {missing > 0 && (
        <Alert tone="warning" title={`${plural(missing, 'day is', 'days are')} not saved yet`}>
          The numbers below leave them out, and the chart has a gap there.
        </Alert>
      )}
      <Performance
        figures={figuresOf(data)}
        spots={spotsOf(data.points, (numbers) => numbers)}
        weekly={data.step > 1}
      />
      <div className="grid items-start gap-4 xl:grid-cols-2 *:min-w-0">
        {lists.map(({ title, head, note, of }) => (
          <Saved key={title} title={title} missing={of.missing} days={length}>
            <RankingCard
              title={title}
              head={head}
              note={note}
              unit="views"
              columns={[
                { head: 'Sessions a day', format: 'place', width: 'w-29' },
                { head: 'Key events', format: 'count', width: 'w-26' },
              ]}
              compared={of.compared}
              rows={rowsOf(of.rows)}
            />
          </Saved>
        ))}
        <div className="flex flex-col gap-4 *:min-w-0">
          <Counted counted={data.counted} />
          <Shares title="Devices" ranking={data.devices} days={length} />
        </div>
        <Shares title="Countries" ranking={data.countries} days={length} />
        <div className="flex flex-col gap-4 *:min-w-0">
          <Annotations annotations={data.annotations} />
          <Streams streams={data.streams} />
        </div>
      </div>
    </>
  )
}

function figuresOf({ figures: now, earlier: then }: AnalyticsData): Figure[] {
  const average = { format: 'place', average: true } as const
  const total = { format: 'count', whole: true } as const
  const all = [
    { name: 'activeUsers', label: 'Active users', help: 'People, on an average day', ...average },
    { name: 'sessions', label: 'Sessions', help: 'Visits, on an average day', ...average },
    { name: 'screenPageViews', label: 'Views', help: 'Pages and app screens opened', ...total },
    { name: 'keyEvents', label: 'Key events', help: 'Actions you marked as important', ...total },
    { name: 'newUsers', label: 'New users', help: 'People here for the first time', ...total },
    {
      name: 'engagedSessions',
      label: 'Engaged sessions',
      help: 'Over 10 seconds, 2 views or a key event. On an average day',
      ...average,
    },
    {
      name: 'userEngagementDuration',
      label: 'Engagement time',
      help: 'With the site or app in front of them',
      format: 'time',
    },
  ] as const
  const write = { place, count, time }
  return all.map((one) => ({
    ...one,
    value: write[one.format](now[one.name]),
    ...moved(now[one.name], then?.[one.name]),
  }))
}

/** Google writes "(not set)" for what it doesn't know. */
const named = (name: string) => (name === '' || name === '(not set)' ? 'Not known' : name)

const rowsOf = (rows: AnalyticsRanking['rows']) =>
  rows.map(({ name, now, change, gone }) => ({
    name: named(name),
    value: now.screenPageViews,
    change,
    more: [hundredths(now.sessions), now.keyEvents],
    ...(gone && { gone }),
  }))

const Shares = ({
  title,
  ranking: { missing, rows },
  days,
}: {
  title: string
  ranking: AnalyticsRanking
  days: number
}) => (
  <Saved title={title} missing={missing} days={days}>
    <Bars
      title={title}
      by="Views"
      rows={rows
        .filter(({ gone }) => !gone)
        .slice(0, 8)
        .map(({ name, now }) => ({
          name: title === 'Devices' ? name.charAt(0).toUpperCase() + name.slice(1) : named(name),
          value: now.screenPageViews,
          text: count(now.screenPageViews),
          detail: `${count(now.screenPageViews)} views, ${count(now.newUsers)} new users`,
        }))}
    />
  </Saved>
)

function Counted({ counted }: { counted: AnalyticsData['counted'] }) {
  const title = 'Totals from Google'
  if (!counted.length) {
    return (
      <Missing title={title}>
        Nothing saved yet. The sync saves last month, and other periods are kept when an AI app asks
        for them.
      </Missing>
    )
  }
  const unknown = { show: 'Not saved' }
  return (
    <Card>
      <CardHeader
        title={title}
        detail="For whole periods. Someone who came on several days is one user here"
      />
      <DataTable
        label={title}
        className="min-w-110"
        columns={[
          { head: 'Period', first: 'desc' },
          { head: 'Active users', width: 'w-29', cell: 'font-medium', right: true },
          { head: 'Sessions', width: 'w-23', right: true },
          { head: 'Views', width: 'w-20', right: true },
        ]}
        rows={counted.map(({ from, to, numbers }) => ({
          key: from + to,
          cells: [
            { show: dates({ from, to }, true), sort: from + to },
            numbers.activeUsers ?? unknown,
            numbers.sessions ?? unknown,
            numbers.screenPageViews ?? unknown,
          ],
        }))}
      />
    </Card>
  )
}

function Annotations({ annotations }: { annotations: AnalyticsData['annotations'] }) {
  const title = 'Annotations'
  if (!annotations) {
    return (
      <Missing title={title}>
        Nothing saved yet. Ask your AI app for the annotations of this property, and the answer is
        kept here.
      </Missing>
    )
  }
  return (
    <Card>
      <CardHeader
        title={title}
        detail={
          <>
            Remarks on dates in Google Analytics, as of{' '}
            <Time value={annotations.fetchedAt} dateOnly />
          </>
        }
      />
      {annotations.list.slice(0, 20).map((one, i) => (
        <div key={i} className="flex items-center gap-3 border-t px-4 py-2">
          <div className="min-w-0 flex-1 break-words">
            <p className="font-medium">{one.title ?? 'No title'}</p>
            <p className="text-small text-muted-foreground">
              {one.start_date === one.end_date
                ? `${day(one.start_date)} ${one.start_date.slice(0, 4)}`
                : dates({ from: one.start_date, to: one.end_date }, true)}
              {one.description && `. ${one.description}`}
            </p>
          </div>
          {one.by_google && <Badge>By Google</Badge>}
        </div>
      ))}
      {!annotations.list.length && (
        <p className="px-4 pb-4 text-muted-foreground">This property has none.</p>
      )}
    </Card>
  )
}

function Streams({ streams }: { streams: AnalyticsData['streams'] }) {
  const title = 'Data streams'
  if (!streams) {
    return (
      <Missing title={title}>
        Nothing saved yet. Ask your AI app for the details of this property, and the answer is kept
        here.
      </Missing>
    )
  }
  return (
    <Card>
      <CardHeader
        title={title}
        detail={
          <>
            The sites and apps that send numbers, as of <Time value={streams.fetchedAt} dateOnly />
          </>
        }
      />
      {streams.list.map(({ name, app, at }) => (
        <div key={name + at} className="flex items-center gap-3 border-t px-4 py-2">
          <TwoLines title={name} detail={at} />
          <Badge>{app ? 'App' : 'Site'}</Badge>
        </div>
      ))}
      {!streams.list.length && (
        <p className="px-4 pb-4 text-muted-foreground">This property has none.</p>
      )}
    </Card>
  )
}
