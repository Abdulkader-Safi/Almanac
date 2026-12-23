'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { LineChart, type ChartPoint } from '@/components/ui/line-chart'
import { Filter } from '@/components/ui/menu'
import { Stat, Trend } from '@/components/ui/stat'
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
import { Tab, Tabs, TabsContent, TabsList } from '@/components/ui/tabs'
import { Tabs as Radix } from 'radix-ui'

import type { Point, Ranking } from './search-data'
import { count, dates, day, month, percent, place, shortUrl } from './search-words'

type Option = { value: string; label: string }

/** The choices live in the address, so a link or a reload shows the same numbers. */
export function SearchFilters({
  path,
  days,
  type,
  periods,
  types,
}: {
  path: string
  days: string
  type: string
  periods: Option[]
  types: Option[]
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const go = (change: object) =>
    start(() =>
      router.push(`${path}?${new URLSearchParams({ days, type, ...change })}`, { scroll: false }),
    )
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={busy}>
      <Filter name="Period" value={days} options={periods} onChange={(days) => go({ days })} />
      {types.length > 1 && (
        <Filter name="Search" value={type} options={types} onChange={(type) => go({ type })} />
      )}
      {busy && (
        <p role="status" className="text-muted-foreground">
          Loading
        </p>
      )}
    </div>
  )
}

type Name = 'clicks' | 'impressions' | 'ctr' | 'position'
export type Figure = { name: Name; value: string; change?: number; unit?: string; note?: string }
const measures = {
  clicks: { label: 'Clicks', help: 'Visits that came from Google', format: count },
  impressions: { label: 'Impressions', help: 'Times Google showed the site', format: count },
  ctr: { label: 'Click rate', help: 'Clicks for every 100 impressions', format: percent },
  position: { label: 'Average position', help: '1 is the top of the results', format: place },
}

/** The four figures. Each is also the switch for the chart under them. */
export function Performance({ figures, points }: { figures: Figure[]; points: Point[] }) {
  const weekly = points[0].from !== points[0].to
  const long = points.length > 40 && weekly // so the same day and month can come up twice
  return (
    <Card>
      <Radix.Root defaultValue="clicks">
        <Radix.List
          aria-label="What the chart shows"
          className="-mr-px grid grid-cols-2 xl:grid-cols-4"
        >
          {figures.map(({ name, ...figure }) => (
            <Radix.Trigger
              key={name}
              value={name}
              className="flex cursor-pointer flex-col justify-start border-r border-b border-b-border pb-2 text-left -outline-offset-2 hover:bg-muted data-[state=active]:shadow-[inset_0_3px_var(--primary)]"
            >
              <Stat label={measures[name].label} {...figure} />
              <span className="block px-4 pb-1 text-small text-muted-foreground">
                {measures[name].help}
              </span>
            </Radix.Trigger>
          ))}
        </Radix.List>
        {figures.map(({ name }) => {
          const { label, format } = measures[name]
          // Without impressions there is no rate and no position.
          const read = (numbers: Point['now'] | Point['before']) =>
            !numbers || ((name === 'ctr' || name === 'position') && !numbers.impressions)
              ? null
              : numbers[name]
          const chart = points.map((point): ChartPoint => ({
            label: weekly ? dates(point, long) : day(point.to),
            tick: long ? month(point.from) : day(point.from),
            value: read(point.now),
            beforeLabel: point.before
              ? weekly
                ? dates(point.before, long)
                : day(point.before.to)
              : undefined,
            before: read(point.before),
          }))
          const compared = chart.some(({ before }) => before != null)
          return (
            <Radix.Content key={name} value={name} tabIndex={-1} className="p-4">
              <h2 className="mb-3 text-heading">
                {label} per {weekly ? 'week' : 'day'}
              </h2>
              <LineChart
                name={label}
                points={chart}
                format={format}
                whole={name === 'clicks' || name === 'impressions'}
                best={name === 'position' ? 'low' : 'high'}
              />
              <details className="mt-4">
                <summary className="w-fit cursor-pointer text-small text-muted-foreground hover:text-foreground">
                  Show as a table
                </summary>
                <div className="mt-2 max-h-80 overflow-y-auto rounded-md border">
                  <Table label={`${label} as a table`}>
                    <TableHead>
                      <Th>{weekly ? 'Week' : 'Day'}</Th>
                      <Th className="text-right">{label}</Th>
                      {compared && <Th className="text-right">Period before</Th>}
                    </TableHead>
                    <tbody>
                      {chart.map((point, i) => (
                        <Tr key={points[i].to} compact>
                          <Td>{point.label}</Td>
                          <Td className="text-right tabular-nums">
                            {point.value === null ? 'None' : format(point.value)}
                          </Td>
                          {compared && (
                            <Td className="text-right tabular-nums">
                              {point.before == null ? 'None' : format(point.before)}
                            </Td>
                          )}
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </details>
            </Radix.Content>
          )
        })}
      </Radix.Root>
    </Card>
  )
}

const few = 10

/** Queries or pages: the top ones, and what moved since the period before. */
export function RankingCard({
  title,
  by,
  note,
  siteUrl,
  ranking: { compared, top, rises, falls },
}: {
  title: string
  by: 'query' | 'page'
  note?: string
  siteUrl: string
  ranking: Ranking
}) {
  const [all, setAll] = useState(false)
  const lists = [
    { value: 'top', label: 'Top', rows: top, none: 'Nothing in this period.' },
    ...(compared
      ? [
          { value: 'rises', label: 'More clicks', rows: rises, none: 'Nothing got more clicks.' },
          { value: 'falls', label: 'Fewer clicks', rows: falls, none: 'Nothing lost clicks.' },
        ]
      : []),
  ]
  return (
    <Card>
      <CardHeader title={title} detail={note} />
      <Tabs defaultValue="top">
        <TabsList aria-label={title} className="px-4">
          {lists.map(({ value, label }) => (
            <Tab key={value} value={value}>
              {label}
            </Tab>
          ))}
        </TabsList>
        {lists.map(({ value, label, rows, none }) => (
          <TabsContent key={value} value={value} tabIndex={-1}>
            {rows.length ? (
              <Table label={`${title}: ${label}`}>
                <TableHead>
                  <Th>{by === 'query' ? 'Query' : 'Page'}</Th>
                  <Th className="w-18 text-right">Clicks</Th>
                  {compared && <Th className="w-20 text-right">Change</Th>}
                  <Th className="w-26 text-right max-sm:hidden">Impressions</Th>
                  <Th className="w-22 text-right max-sm:hidden">Click rate</Th>
                  <Th className="w-20 text-right max-sm:hidden">Position</Th>
                </TableHead>
                <tbody>
                  {(all ? rows : rows.slice(0, few)).map(({ a, change, ...row }) => (
                    <Tr key={row[by]} compact>
                      <Td title={row[by]}>
                        {by === 'page' ? <PageLink url={row.page!} siteUrl={siteUrl} /> : row.query}
                      </Td>
                      <Td className="text-right font-medium tabular-nums">{count(a.clicks)}</Td>
                      {compared && (
                        <Td>
                          <span className="flex justify-end">
                            {change.clicks ? (
                              <Trend change={change.clicks} unit="" />
                            ) : (
                              <span className="text-small text-muted-foreground">Same</span>
                            )}
                          </span>
                        </Td>
                      )}
                      <Td className="text-right tabular-nums max-sm:hidden">
                        {count(a.impressions)}
                      </Td>
                      <Td className="text-right tabular-nums max-sm:hidden">
                        {a.impressions ? percent(a.ctr) : 'None'}
                      </Td>
                      <Td className="text-right tabular-nums max-sm:hidden">
                        {a.position ? place(a.position) : 'None'}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="p-4 text-muted-foreground">{none}</p>
            )}
            {rows.length > few && (
              <div className="border-t p-2">
                <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
                  {all ? 'Show fewer' : `Show ${rows.length}`}
                </Button>
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </Card>
  )
}

/** Opens the page itself. The address comes from Google, so anything but a web address stays text. */
export const PageLink = ({ url, siteUrl }: { url: string; siteUrl: string }) =>
  /^https?:\/\//.test(url) ? (
    <a href={url} target="_blank" rel="noreferrer" className="hover:underline">
      {shortUrl(url, siteUrl)}
    </a>
  ) : (
    url
  )
