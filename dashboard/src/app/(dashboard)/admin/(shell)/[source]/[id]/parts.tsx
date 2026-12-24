'use client'

import { Check } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition } from 'react'

import { Card, CardHeader } from '@/components/ui/card'
import { DataTable } from '@/components/ui/data-table'
import { Filter } from '@/components/ui/menu'
import { Stat, Trend } from '@/components/ui/stat'
import { Tab, Tabs, TabsContent, TabsList } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import { TrendChart, type Measure } from './charts'
import { formats, MOST, shortUrl, type Format, type Spot } from './words'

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

const written = (value: number | null | undefined, format: Format) => ({
  show: value == null ? 'None' : formats[format](value),
  sort: value,
})

export type Figure = Measure & {
  help: string
  value: string
  change?: number
  unit?: string
  note?: string
  /** Has no numbers over time, so the chart can't show it. */
  still?: boolean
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
  // Four in a row would leave the fifth alone.
  const five = figures.length === 5
  const compared = lines.length === 1 && spots.some(({ before }) => before[first.name] != null)
  return (
    <Card>
      <div
        role="group"
        aria-label="What the chart shows"
        className={cn('-mr-px grid grid-cols-2', five ? 'xl:grid-cols-5' : 'xl:grid-cols-4')}
      >
        {figures.map(({ name, label, help, value, change, unit, note, still }) => {
          if (still) {
            return (
              <div key={name} className="border-r border-b pb-2">
                <Stat label={label} value={value} change={change} unit={unit} note={note} />
                <p className="px-4 pb-1 text-small text-muted-foreground">{help}</p>
              </div>
            )
          }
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
        {figures.length % 2 > 0 && <span className={cn('border-b', five && 'xl:hidden')} />}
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
          <div className="mt-2 overflow-hidden rounded-md border">
            <DataTable
              label={`${title} as a table`}
              // Every column has a width, so on a phone the table scrolls and no head is squeezed.
              columns={[
                { head: weekly ? 'Week' : 'Day', width: weekly ? 'w-48' : 'w-24', first: 'desc' },
                ...lines.map(({ label }) => ({
                  head: label,
                  width: weekly ? 'w-44' : 'w-34',
                  right: true,
                })),
                ...(compared
                  ? [{ head: 'Period before', width: weekly ? 'w-44' : 'w-34', right: true }]
                  : []),
              ]}
              rows={spots.map(({ label, now, before }, i) => ({
                key: i,
                cells: [
                  { show: label, sort: i },
                  ...lines.map(({ name, format }) => written(now[name], format)),
                  ...(compared ? [written(before[first.name], first.format)] : []),
                ],
              }))}
            />
          </div>
        </details>
      </div>
    </Card>
  )
}

export type Ranked = {
  name: string
  value: number
  change: number
  more: (number | null)[]
  /** Only in the period before. */
  gone?: boolean
}

/** Queries, pages or channels: the top ones, and what moved since the period before. */
export function RankingCard({
  title,
  head,
  note,
  unit,
  columns,
  siteUrl,
  compared,
  rows,
}: {
  title: string
  /** What one row is. */
  head: string
  note?: string
  /** What they are ranked by, such as "clicks". */
  unit: string
  /** The other columns, which a phone has no room for. */
  columns: { head: string; format: Format; width: string }[]
  /** Given when the names are web addresses. */
  siteUrl?: string
  compared: boolean
  /** From the top one down. */
  rows: Ranked[]
}) {
  const period = useSearchParams().toString()
  const first = (list: Ranked[]) => list.slice(0, MOST)
  const top = first(rows.filter(({ gone }) => !gone))
  const rises = first(rows.filter((r) => r.change > 0).sort((a, b) => b.change - a.change))
  const falls = first(rows.filter((r) => r.change < 0).sort((a, b) => a.change - b.change))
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
              <DataTable
                label={`${title}: ${label}`}
                resetKey={period}
                columns={[
                  { head },
                  {
                    head: unit[0].toUpperCase() + unit.slice(1),
                    width: 'w-20',
                    cell: 'font-medium',
                    right: true,
                  },
                  ...(compared
                    ? [{ head: 'Change', width: 'w-21', right: true, className: 'max-sm:pr-4' }]
                    : []),
                  ...columns.map(({ head, width }) => ({
                    head,
                    width,
                    right: true,
                    className: 'max-sm:hidden',
                  })),
                ]}
                rows={rows.map(({ name, value, change, more }, i) => ({
                  key: i,
                  cells: [
                    {
                      show: siteUrl ? <PageLink url={name} siteUrl={siteUrl} /> : name,
                      sort: name,
                      title: name,
                    },
                    value,
                    ...(compared
                      ? [
                          {
                            show: (
                              <span className="flex justify-end">
                                {change ? (
                                  <Trend change={change} unit="" />
                                ) : (
                                  <span className="text-small text-muted-foreground">Same</span>
                                )}
                              </span>
                            ),
                            sort: change,
                          },
                        ]
                      : []),
                    ...more.map((value, i) => written(value, columns[i].format)),
                  ],
                }))}
              />
            ) : (
              <p className="p-4 text-muted-foreground">{none}</p>
            )}
            {rows.length === MOST && (
              <p className="border-t px-4 py-2 text-small text-muted-foreground">
                Only the first {MOST.toLocaleString('en')} are here, and sorting covers those.
              </p>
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
