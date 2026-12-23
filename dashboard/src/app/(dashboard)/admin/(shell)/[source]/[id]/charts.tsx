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

import { formats, type Format, type Spot } from './words'

// Recharts writes its own grey on the labels, too dim on a dark card.
const tick = { fill: 'var(--muted-foreground)' }

const Key = ({ color, dashed }: { color: string; dashed?: boolean }) => (
  <span
    aria-hidden
    className="w-4 shrink-0 border-t-2"
    style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }}
  />
)
const beforeColor = 'var(--muted-foreground)'

export type Measure = {
  name: string
  label: string
  format: Format
  /** Its weeks show an average day, because the days don't add up. */
  average?: boolean
  /** Counts have no halves, so neither has their scale. */
  whole?: boolean
  /** Puts 1 at the top, for positions. */
  low?: boolean
}
/**
 * Up to four measures over time, each on its own scale, because clicks and impressions are nowhere
 * near each other. One alone also gets the period before as a dashed line. Two have their scales at
 * the sides. With more there is no room for scales, and the hover box has the numbers.
 */
export function TrendChart({
  lines,
  spots,
}: {
  lines: (Measure & { color: string })[]
  spots: Spot[]
}) {
  const [first] = lines
  const alone = lines.length === 1
  const compared = alone && spots.some(({ before }) => before[first.name] != null)
  const side = (i: number) => (lines.length === 2 ? [' (left)', ' (right)'][i] : '')
  const config: ChartConfig = Object.fromEntries(
    lines.map(({ name, label, color }, i) => [
      name,
      { label: alone ? 'This period' : label + side(i), color },
    ]),
  )
  config.before = { label: 'Period before', color: beforeColor }
  const order = [...lines.map(({ name }) => name), 'before']
  const data = spots.map((spot) => ({
    ...spot.now,
    before: spot.before[first.name] ?? null,
    spot,
  }))
  return (
    <ChartContainer config={config} className="aspect-auto h-65 w-full">
      <LineChart
        data={data}
        aria-label={`${lines.map(({ label }) => label).join(', ')} over time`}
        margin={{ top: 8, right: 8, left: lines.length > 2 ? 8 : 0 }}
      >
        <CartesianGrid vertical={false} yAxisId={first.name} />
        <XAxis
          dataKey="spot.tick"
          tick={tick}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={64} // wide enough that a month is not named twice
          interval="preserveStartEnd"
        />
        {lines.map(({ name, format, whole, low }, i) => (
          <YAxis
            key={name}
            yAxisId={name}
            hide={lines.length > 2}
            orientation={i ? 'right' : 'left'}
            width="auto"
            tick={tick}
            tickLine={false}
            axisLine={false}
            domain={[low ? 1 : 0, 'auto']}
            reversed={low}
            allowDecimals={!whole}
            // The scale can round down to 0, and no result has position 0.
            tickFormatter={(value: number) => (low && value < 1 ? '' : formats[format](value))}
          />
        ))}
        <ChartTooltip
          filterNull={false}
          content={
            <ChartTooltipContent
              hideLabel={alone}
              labelFormatter={(_, payload) => (payload[0]?.payload as { spot: Spot }).spot.label}
              formatter={(value, name, _item, _index, payload) => {
                const { spot } = payload as unknown as { spot: Spot }
                const before = name === 'before'
                if (before && !spot.beforeLabel) return null
                const line = lines.find((one) => one.name === name) ?? first
                return (
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Key color={before ? beforeColor : line.color} dashed={before} />
                    <span className="font-semibold tabular-nums">
                      {typeof value === 'number' ? formats[line.format](value) : 'None'}
                    </span>
                    <span className="text-muted-foreground">
                      {before ? spot.beforeLabel : alone ? spot.label : line.label}
                    </span>
                  </span>
                )
              }}
            />
          }
        />
        {(compared || !alone) && (
          <ChartLegend
            verticalAlign="top"
            align="left"
            itemSorter={({ dataKey }) => order.indexOf(String(dataKey))}
            content={<ChartLegendContent className="flex-wrap justify-start gap-y-1" />}
          />
        )}
        {lines.map(({ name, color }) => (
          <Line
            key={name}
            yAxisId={name}
            dataKey={name}
            stroke={color}
            strokeWidth={2}
            // A day between two missing ones has no line, so it gets a dot.
            dot={({ index = 0, cx, cy, value }) =>
              value != null &&
              spots[index - 1]?.now[name] == null &&
              spots[index + 1]?.now[name] == null ? (
                <circle key={index} cx={cx} cy={cy} r={3} fill={color} />
              ) : (
                <g key={index} />
              )
            }
            activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
        {compared && (
          <Line
            yAxisId={first.name}
            dataKey="before"
            zIndex={399} // under this period's line, which is at 400
            stroke={beforeColor}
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

/** `text` is the value as people read it, `detail` a sentence with everything there is to say. */
export type Share = { name: string; value: number; text: string; detail: string }

/** One number by name, the most first. */
export function ShareChart({ title, rows }: { title: string; rows: Share[] }) {
  return (
    <>
      <ChartContainer
        config={{ value: { color: 'var(--chart-1)' } }}
        className="aspect-auto w-full"
        style={{ height: rows.length * 36 }}
      >
        <BarChart
          data={rows}
          layout="vertical"
          aria-label={title}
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
                  const { name, detail } = payload as unknown as Share
                  return (
                    <span className="whitespace-nowrap">
                      <span className="font-semibold">{name}</span>: {detail}
                    </span>
                  )
                }}
              />
            }
          />
          <Bar
            dataKey="value"
            fill="var(--color-value)"
            barSize={16}
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="text"
              position="right"
              offset={8}
              className="fill-foreground font-medium"
            />
          </Bar>
        </BarChart>
      </ChartContainer>
      <ul className="sr-only">
        {rows.map(({ name, detail }) => (
          <li key={name}>
            {name}: {detail}
          </li>
        ))}
      </ul>
    </>
  )
}
