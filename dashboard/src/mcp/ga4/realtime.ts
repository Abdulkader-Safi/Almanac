import { z } from 'zod'

import { askGa4 } from '@/lib/planner/askGa4'
import { reasonOf } from '@/lib/planner/ensure'

import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as ga4 from './shared'

export const realtime = defineTool({
  name: 'ga4_realtime',
  title: 'Google Analytics right now',
  description:
    'Who is on the site or app now: the last 30 minutes in Google Analytics. Always asks Google and is never saved. It has fewer names than ga4_run_report. Metrics: activeUsers, screenPageViews, eventCount, keyEvents. Dimensions: country, city, deviceCategory, platform, unifiedScreenName, eventName, minutesAgo.',
  input: z.object({
    property_id: ga4.propertyId,
    dimensions: ga4.dimensions.max(4).default([]),
    metrics: ga4.metrics.default(['activeUsers']),
    row_limit: z.number().int().min(1).max(1_000).default(100),
  }),
  run: async (args, context) => {
    const property = await ga4.ga4Property(context, args.property_id)
    const need = ga4.needFor(context, property)
    const dimensions = [...new Set(args.dimensions)]
    const metrics = [...new Set(args.metrics)]
    const requestBody = {
      dimensions: dimensions.map((name) => ({ name })),
      metrics: metrics.map((name) => ({ name })),
      limit: String(args.row_limit),
    }
    const fetchedAt = new Date()
    const answer = await askGa4(context.payload, need, ({ data }, options) =>
      data.properties.runRealtimeReport({ property: property.propertyId, requestBody }, options),
    ).catch((error) => {
      throw new ToolError(reasonOf(error, need.signal, 'ga4'))
    })
    context.log.source = 'google'
    const rows = (answer.rows ?? []).map(({ dimensionValues, metricValues }) =>
      Object.fromEntries([
        ...dimensions.map((name, i) => [name, dimensionValues?.[i].value ?? '']),
        ...metrics.map((name, i) => [name, Number(metricValues?.[i].value ?? 0)]),
      ]),
    )
    const truncated = (answer.rowCount ?? 0) > rows.length
    const notes = rows.length ? [] : ['Nobody was active in the last 30 minutes.']
    const origin = { source: 'google', googleCalls: 1, dataThrough: null } as const
    return result({ rows }, [{ ...origin, fetchedAt, truncated, notes }])
  },
})
