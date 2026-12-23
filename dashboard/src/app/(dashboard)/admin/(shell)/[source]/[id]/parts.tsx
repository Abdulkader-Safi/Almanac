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
import { formats, shortUrl, type Format, type Spot } from './words'

type Option = { value: string; label: string }

/** The choices live in the address, so a link or a reload shows the same numbers. */
export function PeriodFilters({
  path,
  days,
  type,
  periods,
  types = [],
}: {
  path: string
  days: string
  /** Only Search Console has these. */
  type?: string
  types?: Option[]
  periods: Option[]
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const go = (change: object) =>
    start(() =>
      router.push(`${path}?${new URLSearchParams({ days, ...(type && { type }), ...change })}`, {
        scroll: false,
      }),
    )
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={busy}>
      <Filter name="Period" value={days} options={periods} onChange={(days) => go({ days })} />
      {types.length > 1 && (
        <Filter name="Search" value={type!} options={types} onChange={(type) => go({ type })} />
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
    .map(({ label, ...one }) => ({
      ...one,
      label: weekly && one.average ? `${label} a day` : label,
      color: color(one.name),
    }))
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
        {/* Closes the line under an odd number of figures. */}
        {figures.length % 2 > 0 && <span className="border-b" />}
      </div>
      <div className="p-4">
        <h2 className="text-heading">
          {title}
          {weekly && lines.some(({ average }) => average)
            ? ', week by week'
            : ` per ${weekly ? 'week' : 'day'}`}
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

export type Ranked = { name: string; value: string; change: number; cells: string[] }

/** Queries, pages or channels: the top ones, and what moved since the period before. */
export function RankingCard({
  title,
  head,
  note,
  unit,
  columns,
  siteUrl,
  compared,
  top,
  rises,
  falls,
}: {
  title: string
  /** What one row is. */
  head: string
  note?: string
  /** What they are ranked by, such as "clicks". */
  unit: string
  /** The other columns, which a phone has no room for. */
  columns: string[]
  /** Given when the names are web addresses. */
  siteUrl?: string
  compared: boolean
  top: Ranked[]
  rises: Ranked[]
  falls: Ranked[]
}) {
  const [all, setAll] = useState(false)
  const lists = [
    { value: 'top', label: 'Top', rows: top, none: 'Nothing in this period.' },
    ...(compared
      ? [
          { value: 'rises', label: `More ${unit}`, rows: rises, none: `Nothing got more ${unit}.` },
          { value: 'falls', label: `Fewer ${unit}`, rows: falls, none: `Nothing lost ${unit}.` },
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
                  <Th>{head}</Th>
                  <Th className="w-20 text-right">{unit[0].toUpperCase() + unit.slice(1)}</Th>
                  {compared && <Th className="w-20 text-right">Change</Th>}
                  {columns.map((column) => (
                    <Th key={column} className="w-24 px-2 text-right last:pr-4 max-sm:hidden">
                      {column}
                    </Th>
                  ))}
                </TableHead>
                <tbody>
                  {(all ? rows : rows.slice(0, few)).map(({ name, value, change, cells }, i) => (
                    <Tr key={i} compact>
                      <Td title={name}>
                        {siteUrl ? <PageLink url={name} siteUrl={siteUrl} /> : name}
                      </Td>
                      <Td className="text-right font-medium tabular-nums">{value}</Td>
                      {compared && (
                        <Td>
                          <span className="flex justify-end">
                            {change ? (
                              <Trend change={change} unit="" />
                            ) : (
                              <span className="text-small text-muted-foreground">Same</span>
                            )}
                          </span>
                        </Td>
                      )}
                      {cells.map((cell, i) => (
                        <Td
                          key={i}
                          className="px-2 text-right tabular-nums last:pr-4 max-sm:hidden"
                        >
                          {cell}
                        </Td>
                      ))}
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
