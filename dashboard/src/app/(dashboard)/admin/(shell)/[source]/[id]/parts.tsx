'use client'

import { Check } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Filter } from '@/components/ui/menu'
import { Stat, Trend } from '@/components/ui/stat'
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
import { Tab, Tabs, TabsContent, TabsList } from '@/components/ui/tabs'

import { TrendChart, type Measure } from './charts'
import type { Ranking } from './search-data'
import { count, formats, percent, place, shortUrl, type Format, type Spot } from './words'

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

export type Figure = Measure & {
  help: string
  value: string
  change?: number
  unit?: string
  note?: string
}
const most = 4 // colours, and lines anyone can still tell apart

/** The figures. Each is also a switch for its line in the chart under them. */
export function Performance({
  figures,
  spots,
  weekly,
}: {
  figures: Figure[]
  spots: Spot[]
  weekly: boolean
}) {
  // The place in this list is the colour, so a line keeps its own when another one goes.
  const [picked, setPicked] = useState<(string | null)[]>([figures[0].name])
  const on = picked.filter((name) => figures.some((one) => one.name === name))
  const toggle = (name: string) => {
    if (on.includes(name)) {
      if (on.length > 1) setPicked(picked.map((one) => (one === name ? null : one)))
      return
    }
    const free = picked.findIndex((one) => !on.includes(one))
    if (on.length < most) {
      setPicked(free < 0 ? [...picked, name] : picked.map((one, i) => (i === free ? name : one)))
    }
  }
  const color = (name: string) => `var(--chart-${picked.indexOf(name) + 1})`
  const lines = figures
    .filter(({ name }) => on.includes(name))
    .map((one) => ({ ...one, color: color(one.name) }))
  const names = lines.map(({ label }, i) => (i ? label.toLowerCase() : label))
  const title = [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')
  const [first] = lines
  const compared = lines.length === 1 && spots.some(({ before }) => before[first.name] != null)
  const write = (value: number | null | undefined, format: Format) =>
    value == null ? 'None' : formats[format](value)
  return (
    <Card>
      <div
        role="group"
        aria-label="What the chart shows"
        className="-mr-px grid grid-cols-2 xl:grid-cols-4"
      >
        {figures.map(({ name, label, help, value, change, unit, note }) => {
          const shown = on.includes(name)
          return (
            <button
              key={name}
              type="button"
              aria-pressed={shown}
              aria-disabled={shown ? on.length === 1 : on.length === most}
              onClick={() => toggle(name)}
              className="relative flex cursor-pointer flex-col justify-start border-r border-b pb-2 text-left -outline-offset-2 hover:bg-muted aria-disabled:cursor-default"
              style={shown ? { boxShadow: `inset 0 3px ${color(name)}` } : undefined}
            >
              <Stat label={label} value={value} change={change} unit={unit} note={note} />
              <span className="block px-4 pb-1 text-small text-muted-foreground">{help}</span>
              <span
                aria-hidden
                className="absolute top-3.5 right-3.5 grid size-4 place-items-center rounded-sm border border-input text-card"
                style={shown ? { background: color(name), borderColor: color(name) } : undefined}
              >
                {shown && <Check className="size-3" strokeWidth={3} />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="p-4">
        <h2 className="text-heading">
          {title} per {weekly ? 'week' : 'day'}
        </h2>
        <p className="mt-0.5 mb-3 text-small text-muted-foreground">
          {lines.length === 1
            ? 'Pick more figures above to see them together.'
            : 'Each line has its own scale, so compare their shapes. Point at the chart for the numbers.'}
        </p>
        <TrendChart lines={lines} spots={spots} />
        <details className="mt-4">
          <summary className="w-fit cursor-pointer text-small text-muted-foreground hover:text-foreground">
            Show as a table
          </summary>
          <div className="mt-2 max-h-80 overflow-y-auto rounded-md border">
            <Table label={`${title} as a table`}>
              <TableHead>
                <Th>{weekly ? 'Week' : 'Day'}</Th>
                {lines.map(({ name, label }) => (
                  <Th key={name} className="text-right">
                    {label}
                  </Th>
                ))}
                {compared && <Th className="text-right">Period before</Th>}
              </TableHead>
              <tbody>
                {spots.map(({ label, now, before }) => (
                  <Tr key={label} compact>
                    <Td>{label}</Td>
                    {lines.map(({ name, format }) => (
                      <Td key={name} className="text-right tabular-nums">
                        {write(now[name], format)}
                      </Td>
                    ))}
                    {compared && (
                      <Td className="text-right tabular-nums">
                        {write(before[first.name], first.format)}
                      </Td>
                    )}
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        </details>
      </div>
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
