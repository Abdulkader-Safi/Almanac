import type { analyticsdata_v1beta } from 'googleapis/build/src/apis/analyticsdata'
import { z } from 'zod'

import { addDays, dateIn } from '@/lib/dates'
import {
  defaultOrder,
  ensureGa4,
  ga4DatasetFor,
  ga4Report,
  readGa4,
  type Ga4Question,
} from '@/lib/planner/ga4'

import { resolveRange } from '../gsc/shared'
import { offsetOf, page, paging } from '../result'
import { defineTool, ToolError } from '../tool'
import * as ga4 from './shared'

type Expression = analyticsdata_v1beta.Schema$FilterExpression

const date = (what: string) =>
  z
    .string()
    .max(20)
    .describe(`${what} YYYY-MM-DD, today, yesterday or NdaysAgo, in the property's time zone.`)
const match = z
  .enum(['all', 'any'])
  .default('all')
  .describe('Whether all filters must fit, or one.')
const not = z.boolean().default(false).describe('Turns the filter around.')
const dimensionFilter = z.object({
  match,
  filters: z
    .array(
      z.object({
        field: ga4.fieldName,
        operator: z
          .enum(['equals', 'contains', 'begins_with', 'ends_with', 'regex', 'in_list'])
          .default('equals'),
        values: z
          .array(z.string().max(4_096))
          .min(1)
          .max(100)
          .describe('One value, or several for in_list. A regex has to match the whole value.'),
        case_sensitive: z.boolean().default(false),
        not,
      }),
    )
    .min(1)
    .max(20),
})
const metricFilter = z.object({
  match,
  filters: z
    .array(
      z.object({
        field: ga4.fieldName,
        operator: z.enum([
          'equals',
          'less_than',
          'less_than_or_equal',
          'greater_than',
          'greater_than_or_equal',
        ]),
        value: z.number(),
        not,
      }),
    )
    .min(1)
    .max(20),
})

const matchTypes = {
  equals: 'EXACT',
  contains: 'CONTAINS',
  begins_with: 'BEGINS_WITH',
  ends_with: 'ENDS_WITH',
  regex: 'FULL_REGEXP',
}
const joined = (match: 'all' | 'any', expressions: Expression[]): Expression =>
  match === 'all' ? { andGroup: { expressions } } : { orGroup: { expressions } }
const turned = (not: boolean, filter: Expression): Expression =>
  not ? { notExpression: filter } : filter

function dimensionExpression({ match, filters }: z.infer<typeof dimensionFilter>) {
  const each = filters.map(({ field, operator, values, case_sensitive: caseSensitive, not }) => {
    if (operator === 'in_list') {
      return turned(not, { filter: { fieldName: field, inListFilter: { values, caseSensitive } } })
    }
    if (values.length > 1)
      throw new ToolError(`${operator} takes one value. Use in_list for several.`)
    const stringFilter = { matchType: matchTypes[operator], value: values[0], caseSensitive }
    return turned(not, { filter: { fieldName: field, stringFilter } })
  })
  return joined(match, each)
}
function metricExpression({ match, filters }: z.infer<typeof metricFilter>) {
  const each = filters.map(({ field, operator, value, not }) => {
    const operation = operator === 'equals' ? 'EQUAL' : operator.toUpperCase()
    const numericFilter = { operation, value: { doubleValue: value } }
    return turned(not, { filter: { fieldName: field, numericFilter } })
  })
  return joined(match, each)
}

export const runReport = defineTool({
  name: 'ga4_run_report',
  title: 'Google Analytics report',
  description:
    "Runs a Google Analytics 4 report: any metrics, broken down by any dimensions, over up to four date ranges. Common metrics: activeUsers, newUsers, sessions, engagedSessions, screenPageViews, keyEvents, bounceRate, averageSessionDuration, totalRevenue. Common dimensions: date, sessionDefaultChannelGroup, sessionSourceMedium, landingPage, pagePath, country, deviceCategory, eventName. ga4_metadata lists the rest. Leave dimensions out to get a total. Don't add up users or sessions over days or rows: one person or visit can count in several.",
  input: z.object({
    property_id: ga4.propertyId,
    dimensions: ga4.dimensions.default([]).describe('What to break down by.'),
    metrics: ga4.metrics.describe('What to count.'),
    date_ranges: z
      .array(z.object({ start_date: date('First date.'), end_date: date('Last date, included.') }))
      .min(1)
      .max(4)
      .default([{ start_date: '28daysAgo', end_date: 'yesterday' }])
      .describe('With more than one, each row says its date_range.'),
    dimension_filter: dimensionFilter.optional(),
    metric_filter: metricFilter.optional(),
    order_bys: z
      .array(z.object({ field: ga4.fieldName, desc: z.boolean().default(true) }))
      .max(5)
      .default([])
      .describe('Dimensions or metrics of this report. Default: biggest first, or by date.'),
    ...paging,
  }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await ga4.ga4Property(context, args.property_id)
    const timeZone = ga4.zoneOf(property)
    const ranges = args.date_ranges.map((range) => resolveRange(range, timeZone))
    const dimensions = [...new Set(args.dimensions)]
    const metrics = [...new Set(args.metrics)]
    for (const { field } of args.order_bys) {
      if (![...dimensions, ...metrics].includes(field)) {
        throw new ToolError(
          `order_bys has ${field}, which isn't in this report. Add it there first.`,
        )
      }
    }
    const question: Ga4Question = {
      dimensions,
      metrics,
      orders: args.order_bys.length ? args.order_bys : defaultOrder({ dimensions, metrics }),
      dimensionFilter: args.dimension_filter && dimensionExpression(args.dimension_filter),
      metricFilter: args.metric_filter && metricExpression(args.metric_filter),
    }
    const offset = offsetOf(args)
    const need = { ...ga4.needFor(context, property), timeZone }
    const body = {
      date_ranges: ranges.map(({ from, to }) => ({ start_date: from, end_date: to })),
      time_zone: timeZone,
      currency: property.currencyCode ?? null,
    }
    const late = ranges.some(({ to }) => to > addDays(dateIn(timeZone), -2))
    const notes = late
      ? ['Google is still counting the last 1 to 2 days, so their numbers can change.']
      : []

    const dataset = ranges.length === 1 && ga4DatasetFor(question, ranges[0])
    if (dataset) {
      const wanted = { ...need, ...ranges[0], dataset }
      const origin = await ensureGa4(payload, wanted)
      log.source = origin.source
      const limit = args.row_limit + 1
      const rows = await readGa4(payload, wanted, question, { limit, offset })
      return page(args, body, rows, [origin], notes)
    }
    const { rows, origin } = await ga4Report(payload, need, question, ranges)
    log.source = origin.source
    return page(args, body, rows.slice(offset), [origin], notes)
  },
})
