import { ChartLine } from 'lucide-react'

import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { bounceRate, visitTime, type Numbers } from '@/lib/umami/reports'

import { plural } from '../../connections/words'
import { Bars, moved } from '../../[source]/[id]/cards'
import { Performance, PeriodFilters, RankingCard, type Figure } from '../../[source]/[id]/parts'
import { periods } from '../../[source]/[id]/period'
import { count, dates, formats, spotsOf } from '../../[source]/[id]/words'
import type { Moved, WebsiteData } from './data'

const country = new Intl.DisplayNames('en', { type: 'region' })
const names = {
  countries: (code: string) => (/^[A-Z]{2}$/.test(code) ? (country.of(code) ?? code) : code),
  // "organicSearch"
  channels: (name: string) => sentence(name.replace(/([A-Z])/g, ' $1').toLowerCase()),
  devices: (name: string) => sentence(name),
  // "ios-webview"
  browsers: (name: string) => sentence(name.replaceAll('-', ' ')).replace(/^Ios\b/, 'iOS'),
  systems: (name: string) => name,
}
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const read = (numbers: Numbers) => ({
  visitors: numbers.visitors,
  visits: numbers.visits,
  pageviews: numbers.pageviews,
  bounceRate: bounceRate(numbers),
  visitTime: visitTime(numbers),
})

function figuresOf(now: Numbers, then: Numbers | null): Figure[] {
  const all = [
    { name: 'visitors', label: 'Visitors', help: 'Different people', format: 'count' },
    { name: 'pageviews', label: 'Views', help: 'Pages opened', format: 'count' },
    { name: 'visits', label: 'Visits', help: 'Times someone came', format: 'count' },
    { name: 'bounceRate', label: 'Bounce rate', help: 'Left after one page', format: 'percent' },
    { name: 'visitTime', label: 'Visit time', help: 'On average', format: 'time' },
  ] as const
  const [current, earlier] = [read(now), then && read(then)]
  return all.map((one) => ({
    ...one,
    ...(one.format === 'count' && { whole: true }),
    // Umami doesn't have these per day.
    ...(['visits', 'bounceRate', 'visitTime'].includes(one.name) && { still: true }),
    // Someone who comes on two days is one visitor of the week, so days can't be added up.
    ...(one.name === 'visitors' && { average: true, whole: false, format: 'place' as const }),
    value: formats[one.format](current[one.name]),
    ...moved(current[one.name], earlier?.[one.name]),
  }))
}

/** What Umami knows about one property, in the order of the Google pages. */
export function WebsiteView({ data, path }: { data: WebsiteData; path: string }) {
  const { today, period } = data
  const soFar = `Today so far: ${plural(today.visitors, 'visitor', 'visitors')}, ${plural(today.pageviews, 'view', 'views')}.`
  if (!period) {
    return (
      <Card>
        <EmptyState icon={ChartLine} title="No full day yet">
          {soFar} The chart starts after the first day with visits.
        </EmptyState>
      </Card>
    )
  }
  const { range, before, compared, step } = period
  const rows = (list: Moved[], by: 'pageviews' | 'visitors', more: (row: Moved) => number[]) =>
    list.map((row) => ({
      name: row.name,
      value: row[by],
      change: row.change,
      more: more(row),
      ...(row.gone && { gone: true }),
    }))
  const share = (kind: keyof typeof names, title: string) => (
    <Bars
      title={title}
      by="Visitors"
      rows={period[kind].map((one) => ({
        name: one.name ? names[kind](one.name) : 'Not known',
        value: one.count,
        text: count(one.count),
        detail: plural(one.count, 'visitor', 'visitors'),
      }))}
    />
  )
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PeriodFilters path={path} days={String(period.days)} periods={periods} />
        <p className="text-muted-foreground">
          {dates(range, true)}
          {compared
            ? `, compared with ${dates(before, true)}`
            : '. Umami has no full period before it, so nothing is compared'}
          . {soFar}
        </p>
      </div>
      <Performance
        figures={figuresOf(period.figures, period.earlier)}
        spots={spotsOf(period.points, ({ visitors, pageviews }) => ({
          visitors: visitors / step,
          pageviews,
        }))}
        weekly={step > 1}
      />
      <div className="grid items-start gap-4 xl:grid-cols-2 *:min-w-0">
        <RankingCard
          title="Pages"
          head="Page"
          note="What people opened"
          unit="views"
          columns={[
            { head: 'Visitors', format: 'count', width: 'w-23' },
            { head: 'Visits', format: 'count', width: 'w-20' },
          ]}
          compared={compared}
          rows={rows(period.pages, 'pageviews', (n) => [n.visitors, n.visits])}
        />
        <RankingCard
          title="Sources"
          head="Site"
          note="The sites people came from. Direct visits are under Channels"
          unit="visitors"
          columns={[
            { head: 'Views', format: 'count', width: 'w-20' },
            { head: 'Visits', format: 'count', width: 'w-20' },
          ]}
          compared={compared}
          rows={rows(period.sources, 'visitors', (n) => [n.pageviews, n.visits])}
        />
        <RankingCard
          title="Events"
          head="Event"
          note="Actions your site sends to Umami"
          unit="events"
          columns={[]}
          compared={compared}
          rows={rows(period.events, 'pageviews', () => [])}
        />
        {share('channels', 'Channels')}
        {share('countries', 'Countries')}
        {share('devices', 'Devices')}
        {share('browsers', 'Browsers')}
        {share('systems', 'Operating systems')}
      </div>
    </>
  )
}
