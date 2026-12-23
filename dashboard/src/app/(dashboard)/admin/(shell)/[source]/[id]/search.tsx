import { Search } from 'lucide-react'
import type { ReactNode } from 'react'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { EmptyState } from '@/components/ui/empty-state'
import { Time } from '@/components/ui/time'

import { plural } from '../../connections/words'
import { ShareChart } from './charts'
import { periods, searchTypes, type SearchData } from './search-data'
import { PageLink, Performance, RankingCard, SearchFilters, type Figure } from './parts'
import { count, dates, percent, place, reasons, shortUrl, spotsOf } from './words'

/** Everything saved about a Search Console property, the main numbers first. */
export function SearchView({
  data,
  path,
  siteUrl,
}: {
  data: SearchData | null
  path: string
  siteUrl: string
}) {
  if (!data) {
    return (
      <Card>
        <EmptyState icon={Search} title="No search numbers yet">
          They show up here as soon as the first days are synced.
        </EmptyState>
      </Card>
    )
  }
  const { range, before, missing, totals, queries, pages, countries, devices, namedClicks } = data
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchFilters
          path={path}
          days={String(data.days)}
          type={data.type}
          periods={periods}
          types={data.types.map((type) => ({ value: type, label: searchTypes[type] }))}
        />
        <p className="text-muted-foreground">
          {dates(range, true)}
          {before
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
        figures={figuresOf(totals, Boolean(before))}
        spots={spotsOf(data.points, ({ clicks, impressions, ctr, position }) => ({
          clicks,
          impressions,
          // Without impressions there is no rate and no position.
          ctr: impressions ? ctr : null,
          position: impressions ? position : null,
        }))}
        weekly={data.points[0].from !== data.points[0].to}
      />
      <div className="grid items-start gap-4 xl:grid-cols-2 *:min-w-0">
        {queries && (
          <Saved title="Queries" missing={queries.missing} days={data.points}>
            <RankingCard
              title="Queries"
              by="query"
              siteUrl={siteUrl}
              note={
                totals && namedClicks !== null && namedClicks < totals.a.clicks
                  ? `Google names the search behind ${count(namedClicks)} of ${count(totals.a.clicks)} clicks`
                  : 'What people searched for'
              }
              ranking={queries}
            />
          </Saved>
        )}
        {pages && (
          <Saved title="Pages" missing={pages.missing} days={data.points}>
            <RankingCard
              title="Pages"
              by="page"
              siteUrl={siteUrl}
              note="Where they landed"
              ranking={pages}
            />
          </Saved>
        )}
        {countries && (
          <Saved title="Countries" missing={countries.missing} days={data.points}>
            <Bars title="Countries" rows={countries.rows} />
          </Saved>
        )}
        <div className="flex flex-col gap-4">
          {devices && (
            <Saved title="Devices" missing={devices.missing} days={data.points}>
              <Bars title="Devices" rows={devices.rows} />
            </Saved>
          )}
          <AiResults ai={data.ai} siteUrl={siteUrl} />
        </div>
        <IndexStatus index={data.index} siteUrl={siteUrl} />
        <Sitemaps sitemaps={data.sitemaps} />
      </div>
    </>
  )
}

function figuresOf(totals: SearchData['totals'], compared: boolean): Figure[] {
  const now = totals?.a ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 }
  const then = compared ? totals?.b : undefined
  const round = (n: number) => Math.round(n * 10) / 10
  const moved = (now: number, then?: number) => {
    if (then === undefined) return {}
    return then ? { change: Math.round(((now - then) / then) * 100) } : { note: 'none before' }
  }
  const both = then && now.impressions > 0 && then.impressions > 0
  const figures: Figure[] = [
    {
      name: 'clicks',
      label: 'Clicks',
      help: 'Visits that came from Google',
      format: 'count',
      whole: true,
      value: count(now.clicks),
      ...moved(now.clicks, then?.clicks),
    },
    {
      name: 'impressions',
      label: 'Impressions',
      help: 'Times Google showed the site',
      format: 'count',
      whole: true,
      value: count(now.impressions),
      ...moved(now.impressions, then?.impressions),
    },
    {
      name: 'ctr',
      label: 'Click rate',
      help: 'Clicks for every 100 impressions',
      format: 'percent',
      value: now.impressions ? percent(now.ctr) : 'None',
      ...(both && { change: round((now.ctr - then.ctr) * 100), unit: ' points' }),
    },
  ]
  // Discover and Google News have no positions. A lower one is better, so a fall counts as up.
  if (now.position) {
    figures.push({
      name: 'position',
      label: 'Average position',
      help: '1 is the top of the results',
      format: 'place',
      low: true,
      value: place(now.position),
      ...(both &&
        then.position && { change: round(then.position - now.position), unit: ' places' }),
    })
  }
  return figures
}

/** Says when a part has no saved days, or only some, instead of showing numbers that look complete. */
function Saved({
  title,
  missing,
  days,
  children,
}: {
  title: string
  missing: number
  days: SearchData['points']
  children: ReactNode
}) {
  const all = days.length * (days[0].from === days[0].to ? 1 : 7)
  if (!missing) return children
  if (missing >= all) {
    return (
      <Card>
        <CardHeader title={title} />
        <p className="px-4 pb-4 text-muted-foreground">Not saved yet for these dates.</p>
      </Card>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {children}
      <p className="text-small text-muted-foreground">
        {title}: {all - missing} of {all} days saved, so the real numbers are higher.
      </p>
    </div>
  )
}

function Bars({
  title,
  rows,
}: {
  title: string
  rows: NonNullable<SearchData['devices']>['rows']
}) {
  return (
    <Card>
      <CardHeader title={title} detail="By clicks" />
      <div className="px-4 pt-1 pb-4">
        {rows.length ? (
          <ShareChart
            title={`Clicks: ${title.toLowerCase()}`}
            rows={rows.map(({ name, clicks, impressions }) => ({
              name,
              value: clicks,
              text: count(clicks),
              detail: `${count(clicks)} clicks from ${count(impressions)} impressions`,
            }))}
          />
        ) : (
          <p className="text-muted-foreground">Nothing in this period.</p>
        )}
      </div>
    </Card>
  )
}

/** One big figure and the words that explain it. */
const Lead = ({ value, children }: { value: string; children: ReactNode }) => (
  <p className="px-4 pt-1 pb-4">
    <span className="mr-2 text-figure">{value}</span>
    <span className="text-muted-foreground">{children}</span>
  </p>
)

const Missing = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card>
    <CardHeader title={title} />
    <p className="px-4 pb-4 text-muted-foreground">{children}</p>
  </Card>
)

function AiResults({ ai, siteUrl }: { ai: SearchData['ai']; siteUrl: string }) {
  const title = "Google's AI answers"
  if (!ai) {
    return (
      <Missing title={title}>
        Nothing saved yet. Ask your AI app for the AI results of this property, and the answer is
        kept here.
      </Missing>
    )
  }
  return (
    <Card>
      <CardHeader title={title} detail={`${dates(ai, true)}, the last time someone asked`} />
      <Lead value={count(ai.clicks)}>
        clicks came from AI answers
        {ai.ofClicks ? `, ${percent(ai.clicks / ai.ofClicks)} of all ${count(ai.ofClicks)}` : ''}.
        They showed the site {count(ai.impressions)} times.
      </Lead>
      {ai.pages.length > 0 && (
        <ul className="border-t">
          {ai.pages.map(({ page, clicks }) => (
            <li key={page} className="flex gap-3 border-b px-4 py-2.25 last:border-b-0">
              <span className="min-w-0 flex-1 truncate" title={page}>
                <PageLink url={page} siteUrl={siteUrl} />
              </span>
              <span className="font-medium tabular-nums">
                {count(clicks)}
                <span className="sr-only"> clicks</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function IndexStatus({ index, siteUrl }: { index: SearchData['index']; siteUrl: string }) {
  if (!index) {
    return (
      <Missing title="Pages in Google">
        No page has been checked yet. Ask your AI app for the index status of this property, and the
        answer is kept here.
      </Missing>
    )
  }
  const { checked, indexed, left } = index
  return (
    <Card>
      <CardHeader
        title="Pages in Google"
        detail={
          <>
            Only the pages someone asked about, last checked <Time value={index.to} dateOnly />
          </>
        }
      />
      <Lead value={`${count(indexed)} of ${count(checked)}`}>checked pages are in Google.</Lead>
      {left.map(({ reason, pages, urls }) => (
        <details key={reason} className="group border-t">
          <summary className="flex cursor-pointer items-center gap-3 px-4 py-2 -outline-offset-2 hover:bg-muted">
            <TwoLines
              title={reason || 'Google gives no reason'}
              detail={reasons[reason] ?? 'Not in Google.'}
            />
            <Badge tone="warning">{plural(pages, 'page', 'pages')}</Badge>
          </summary>
          <ul className="px-4 pb-3">
            {urls.map((url) => (
              <li key={url} className="truncate py-1" title={url}>
                <PageLink url={url} siteUrl={siteUrl} />
              </li>
            ))}
            {pages > urls.length && (
              <li className="py-1 text-muted-foreground">And {count(pages - urls.length)} more</li>
            )}
          </ul>
        </details>
      ))}
    </Card>
  )
}

function Sitemaps({ sitemaps }: { sitemaps: SearchData['sitemaps'] }) {
  if (!sitemaps) {
    return (
      <Missing title="Sitemaps">
        Nothing saved yet. Ask your AI app for the sitemaps of this property, and the answer is kept
        here.
      </Missing>
    )
  }
  return (
    <Card>
      <CardHeader
        title="Sitemaps"
        detail={
          <>
            The lists of pages Google got from the site, as of{' '}
            <Time value={sitemaps.fetchedAt} dateOnly />
          </>
        }
      />
      {sitemaps.list.map(({ url, pages, lastRead, errors, warnings }) => (
        <div key={url} className="flex items-center gap-3 border-t px-4 py-2" title={url}>
          <TwoLines
            title={shortUrl(url)}
            detail={
              <>
                {plural(pages, 'page', 'pages')}
                {lastRead ? (
                  <>
                    , read by Google <Time value={lastRead} dateOnly />
                  </>
                ) : (
                  ', not read by Google yet'
                )}
              </>
            }
          />
          {errors > 0 ? (
            <Badge tone="destructive">{plural(errors, 'error', 'errors')}</Badge>
          ) : warnings > 0 ? (
            <Badge tone="warning">{plural(warnings, 'warning', 'warnings')}</Badge>
          ) : (
            <Badge tone="success">Fine</Badge>
          )}
        </div>
      ))}
      {!sitemaps.list.length && (
        <p className="px-4 pb-4 text-muted-foreground">
          Search Console has none for this property.
        </p>
      )}
    </Card>
  )
}
