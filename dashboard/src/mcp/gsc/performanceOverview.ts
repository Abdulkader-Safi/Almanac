import { z } from 'zod'

import { daysBetween } from '@/lib/dates'
import { ensureGsc } from '@/lib/planner/gsc'
import { readGsc } from '@/lib/planner/readGsc'

import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as gsc from './shared'

export const performanceOverview = defineTool({
  name: 'gsc_performance_overview',
  title: 'Performance overview',
  description:
    'Total clicks, impressions, CTR and average position of a Google Search Console property for a date range, and the same for each day. These are the true totals, as Search Console shows them. ctr is a fraction, 0.05 is 5%.',
  input: z.object({ site_url: gsc.siteUrl, ...gsc.range, search_type: gsc.searchType }),
  run: async (args, context) => {
    const property = await gsc.gscProperty(context, args.site_url)
    const { from, to } = gsc.resolveRange(args)
    if (daysBetween(from, to) >= 1_000) throw new ToolError('Ask for at most 1,000 days at once.')
    const need = {
      ...gsc.needOf(context, property, args.search_type, { from, to }),
      dataset: 'total' as const,
    }
    const origin = await ensureGsc(context.payload, need)
    context.log.source = origin.source
    const [[totals], daily] = await Promise.all([
      readGsc(context.payload, need),
      readGsc(context.payload, need, { by: ['date'] }),
    ])
    const { search_type } = args
    return result({ start_date: from, end_date: to, search_type, totals, daily }, [origin])
  },
})
