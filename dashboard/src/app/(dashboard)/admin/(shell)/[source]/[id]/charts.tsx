'use client'

import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from 'recharts'

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'

import { count } from './search-words'

const Solid = () => <span aria-hidden className="w-4 shrink-0 border-t-2 border-chart-1" />
const Dashed = () => (
  <span aria-hidden className="w-4 shrink-0 border-t-2 border-dashed border-muted-foreground" />
)
const lines = {
  value: { label: 'This period', color: 'var(--chart-1)', icon: Solid },
  before: { label: 'Period before', color: 'var(--muted-foreground)', icon: Dashed },
} satisfies ChartConfig

// Recharts writes its own grey on the labels, too dim on a dark card.
const tick = { fill: 'var(--muted-foreground)' }
/** This period first in the legend. The hover box follows the order of the lines. */
const thisFirst = ({ dataKey }: { dataKey?: unknown }) => (dataKey === 'value' ? 0 : 1)

export type ChartPoint = {
  label: string
  /** Shorter, for under the chart. */
  tick: string
  value: number | null
  beforeLabel?: string
  before: number | null
}

/**
 * One measure over time, with the period before as a dashed line. Missing days are a gap.
 * `best: 'low'` puts 1 at the top, for positions.
 */
export function TrendChart({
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
  const compared = points.some(({ before }) => before !== null)
  const low = best === 'low'
  return (
    <ChartContainer config={lines} className="aspect-auto h-65 w-full">
      <LineChart data={points} aria-label={`${name} over time`} margin={{ top: 8, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="tick"
          tick={tick}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={64} // wide enough that a month is not named twice
          interval="preserveStartEnd"
        />
        <YAxis
          width="auto"
          tick={tick}
          tickLine={false}
          axisLine={false}
          domain={[low ? 1 : 0, 'auto']}
          reversed={low}
          allowDecimals={!whole}
          // The scale can round down to 0, and no result has position 0.
          tickFormatter={(value: number) => (low && value < 1 ? '' : format(value))}
        />
        <ChartTooltip
          filterNull={false}
          content={
            <ChartTooltipContent
              hideLabel
              formatter={(value, line, _item, _index, payload) => {
                const point = payload as unknown as ChartPoint
                const before = line === 'before'
                if (before && !point.beforeLabel) return null
                return (
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    {before ? <Dashed /> : <Solid />}
                    <span className="font-semibold tabular-nums">
                      {typeof value === 'number' ? format(value) : 'None'}
                    </span>
                    <span className="text-muted-foreground">
                      {before ? point.beforeLabel : point.label}
                    </span>
                  </span>
                )
              }}
            />
          }
        />
        {compared && (
          <ChartLegend
            verticalAlign="top"
            align="left"
            itemSorter={thisFirst}
            content={<ChartLegendContent className="justify-start" />}
          />
        )}
        <Line
          dataKey="value"
          stroke="var(--color-value)"
          strokeWidth={2}
          // A day between two missing ones has no line, so it gets a dot.
          dot={({ index = 0, cx, cy, value }) =>
            value != null &&
            points[index - 1]?.value == null &&
            points[index + 1]?.value == null ? (
              <circle key={index} cx={cx} cy={cy} r={3} fill="var(--color-value)" />
            ) : (
              <g key={index} />
            )
          }
          activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2 }}
          isAnimationActive={false}
        />
        {compared && (
          <Line
            dataKey="before"
            zIndex={399} // under this period's line, which is at 400
            stroke="var(--color-before)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
        )}
      </LineChart>
    </ChartContainer>
  )
}

export type Share = { name: string; clicks: number; impressions: number }

/** Clicks by name, the most first. */
export function ShareChart({ title, rows }: { title: string; rows: Share[] }) {
  return (
    <>
      <ChartContainer
        config={{ clicks: { label: 'Clicks', color: 'var(--chart-1)' } }}
        className="aspect-auto w-full"
        style={{ height: rows.length * 36 }}
      >
        <BarChart
          data={rows}
          layout="vertical"
          aria-label={`Clicks: ${title.toLowerCase()}`}
          margin={{ top: 0, bottom: 0, left: 0, right: 56 }}
        >
          <XAxis type="number" hide />
          <YAxis
            dataKey="name"
            type="category"
            tick={tick}
            width={136}
            tickLine={false}
            axisLine={false}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                hideLabel
                formatter={(_value, _name, _item, _index, payload) => {
                  const { name, clicks, impressions } = payload as unknown as Share
                  return (
                    <span className="whitespace-nowrap">
                      <span className="font-semibold">{count(clicks)}</span> clicks from{' '}
                      {count(impressions)} impressions, {name}
                    </span>
                  )
                }}
              />
            }
          />
          <Bar
            dataKey="clicks"
            fill="var(--color-clicks)"
            barSize={16}
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="clicks"
              position="right"
              offset={8}
              className="fill-foreground font-medium"
              formatter={(value) => count(Number(value))}
            />
          </Bar>
        </BarChart>
      </ChartContainer>
      <ul className="sr-only">
        {rows.map(({ name, clicks, impressions }) => (
          <li key={name}>
            {name}: {count(clicks)} clicks from {count(impressions)} impressions
          </li>
        ))}
      </ul>
    </>
  )
}
