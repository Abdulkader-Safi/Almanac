'use client'

import { useState, type PointerEvent } from 'react'

import { cn } from '@/lib/utils'

export type ChartPoint = {
  label: string
  /** Shorter, for under the chart. */
  tick: string
  value: number | null
  beforeLabel?: string
  before?: number | null
}

/** Round numbers from `low` up to at least `max`, five at the most. */
export function ticksFor(max: number, low = 0) {
  const rough = Math.max(max, low + 1e-9) / 4
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((n) => n * size).find((n) => n >= rough * (1 - 1e-9))!
  const ticks = Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step)
  return low ? [low, ...ticks.filter((tick) => tick > low)] : ticks
}

/** SVG paths for a line. A missing value breaks it, and a lone one still shows as a dot. */
function path(values: (number | null)[], y: (value: number) => number) {
  const x = (i: number) => (values.length > 1 ? (i / (values.length - 1)) * 100 : 50)
  return values
    .map(
      (value, i) =>
      value === null ? '' : `${values[i - 1] == null ? 'M' : 'L'}${x(i)},${y(value)}${values[i - 1] == null && values[i + 1] == null ? 'h0' : ''}`, // prettier-ignore
    )
    .join('')
}

/**
 * One measure over time, with the period before as a dashed line. Point at it, touch it, or tab to it
 * and use the arrow keys to read a day. `best: 'low'` puts 1 at the top, for positions.
 */
export function LineChart({
  name,
  points,
  format,
  whole,
  best = 'high',
}: {
  name: string
  points: ChartPoint[]
  format: (value: number) => string
  /** Counts have no halves, so neither has their scale. */
  whole?: boolean
  best?: 'high' | 'low'
}) {
  const [at, setAt] = useState<number | null>(null)
  const last = points.length - 1
  const numbers = points.flatMap(({ value, before }) => [value, before]).filter((n) => n != null)
  const low = best === 'low' ? 1 : 0
  const ticks = ticksFor(Math.max(whole ? 4 : 0, low, ...numbers) || 0.01, low)
  const top = ticks.at(-1)!
  const y = (value: number) => {
    const up = ((Math.max(value, low) - low) / (top - low || 1)) * 100
    return best === 'low' ? up : 100 - up
  }
  const compared = points.some(({ before }) => before != null)
  const x = (i: number) => (last ? (i / last) * 100 : 50)
  const point = at === null ? null : points[at]
  const say = ({ label, value, beforeLabel, before }: ChartPoint) =>
    `${label}: ${value === null ? 'not saved' : format(value)}${before != null ? `. ${beforeLabel}: ${format(before)}` : ''}`

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const i = Math.round(((event.clientX - left) / width) * last)
    setAt(Math.min(last, Math.max(0, i)))
  }
  const shown = [0, 1, 2, 3].map((n) => Math.round((n / 3) * last))
  return (
    <div>
      {compared && (
        <ul className="mb-3 flex gap-4 text-small text-muted-foreground">
          <li className="flex items-center gap-2">
            <Key /> This period
          </li>
          <li className="flex items-center gap-2">
            <Key before /> Period before
          </li>
        </ul>
      )}
      <div className="flex gap-2">
        <div aria-hidden className="relative h-55 w-10 shrink-0 text-small text-muted-foreground">
          {ticks.map((tick) => (
            <span
              key={tick}
              style={{ top: `${y(tick)}%` }}
              className="absolute right-0 -translate-y-1/2 tabular-nums"
            >
              {format(tick)}
            </span>
          ))}
        </div>
        <div
          onPointerMove={follow}
          onPointerDown={follow}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setAt(null)}
          className="relative h-55 min-w-0 flex-1 touch-pan-y has-focus-visible:outline-2 has-focus-visible:outline-offset-4"
        >
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible fill-none [&_path]:[stroke-linecap:round] [&_path]:[stroke-linejoin:round] [&_*]:[vector-effect:non-scaling-stroke]"
          >
            {ticks.map((tick) => (
              <line key={tick} x2="100" y1={y(tick)} y2={y(tick)} className="stroke-border" />
            ))}
            <path
              d={path(points.map(({ before }) => before ?? null), y)} // prettier-ignore
              strokeWidth="1.5"
              strokeDasharray="4 4"
              className="stroke-muted-foreground"
            />
            <path
              d={path(points.map(({ value }) => value), y)} // prettier-ignore
              strokeWidth="2"
              className="stroke-chart-1"
            />
          </svg>
          {point && (
            <>
              <div
                aria-hidden
                style={{ left: `${x(at!)}%` }}
                className="absolute inset-y-0 w-px bg-input"
              />
              {point.value !== null && (
                <div
                  aria-hidden
                  style={{ left: `${x(at!)}%`, top: `${y(point.value)}%` }}
                  className="absolute size-2.5 -translate-1/2 rounded-full bg-chart-1 ring-2 ring-card"
                />
              )}
              <div
                aria-hidden
                style={{ left: `${x(at!)}%` }}
                className={cn(
                  'pointer-events-none absolute top-0 z-10 rounded-md border bg-card px-3 py-2 whitespace-nowrap shadow-popover',
                  x(at!) > 50 ? '-translate-x-[calc(100%+8px)]' : 'translate-x-2',
                )}
              >
                <Reading label={point.label} value={point.value} format={format} />
                {point.before != null && (
                  <Reading label={point.beforeLabel!} value={point.before} format={format} before />
                )}
              </div>
            </>
          )}
          <input
            type="range"
            aria-label={`${name}, day by day`}
            aria-valuetext={say(points[at ?? last])}
            min={0}
            max={last}
            value={at ?? last}
            onChange={(event) => setAt(Number(event.target.value))}
            onFocus={() => setAt((now) => now ?? last)}
            onBlur={() => setAt(null)}
            className="pointer-events-none absolute inset-0 size-full opacity-0"
          />
        </div>
      </div>
      <div aria-hidden className="relative mt-2 ml-12 h-4 text-small text-muted-foreground">
        {[...new Set(shown)].map((i) => (
          <span
            key={i}
            style={{ left: `${x(i)}%` }}
            className={cn(
              'absolute whitespace-nowrap',
              i === last && last ? '-translate-x-full' : i > 0 && '-translate-x-1/2',
            )}
          >
            {points[i]?.tick}
          </span>
        ))}
      </div>
    </div>
  )
}

const Key = ({ before }: { before?: boolean }) => (
  <span
    aria-hidden
    className={cn(
      'w-4 shrink-0 border-t-2',
      before ? 'border-dashed border-muted-foreground' : 'border-chart-1',
    )}
  />
)

const Reading = ({
  label,
  value,
  format,
  before,
}: {
  label: string
  value: number | null
  format: (value: number) => string
  before?: boolean
}) => (
  <p className="flex items-center gap-2">
    <Key before={before} />
    <span className="font-semibold tabular-nums">
      {value === null ? 'Not saved' : format(value)}
    </span>
    <span className="text-small text-muted-foreground">{label}</span>
  </p>
)
