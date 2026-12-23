import { z } from 'zod'

import { addDays, daysBetween } from '@/lib/dates'
import type { Origin } from '@/lib/planner/ensure'
import { ensureGsc, unsupported } from '@/lib/planner/gsc'
import { compareGsc, type Change } from '@/lib/planner/readGsc'

import { MAX_CHARS, result } from '../result'
import { defineTool } from '../tool'
import * as gsc from './shared'

export const trafficDrop = defineTool({
  name: 'gsc_traffic_drop',
  title: 'Find a traffic drop',
  description:
    'Where a Google Search Console property lost clicks: the pages and queries that lost the most, compared with the period of the same length just before. In every row a is the period asked about and b the one before. Clicks can drop without fewer impressions (a worse position or CTR) or with them (less demand, or pages gone from Google).',
  input: z.object({
    site_url: gsc.siteUrl,
    ...gsc.range,
    search_type: gsc.searchType,
    row_limit: z.number().int().min(1).max(200).default(50).describe('Pages and queries, each.'),
  }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await gsc.gscProperty(context, args.site_url)
    const { from, to } = gsc.resolveRange(args)
    const before = { from: addDays(from, -daysBetween(from, to) - 1), to: addDays(from, -1) }
    const need = gsc.needOf(context, property, args.search_type, { from, to })
    const origins: Origin[] = []
    const compare = async (by?: 'page' | 'query'): Promise<Change[] | null> => {
      if (by && unsupported(args.search_type, [by])) return null
      const what = { ...need, dataset: by ?? ('total' as const) }
      // The periods touch, so one range covers both.
      origins.push(await ensureGsc(payload, { ...what, from: before.from }))
      return compareGsc(payload, what, before, {
        by,
        order: by ? 'falls' : 'change',
        limit: args.row_limit,
      })
    }
    const totals = await compare()
    const pages = await compare('page')
    const queries = await compare('query')
    const body = {
      period_a: { start_date: from, end_date: to },
      period_b: { start_date: before.from, end_date: before.to },
      search_type: args.search_type,
      totals: totals![0],
      pages,
      queries,
    }
    const answer = result(body, origins, gsc.unfinished(to))
    log.source = answer.meta.source
    // Very long page addresses can make two full lists too big. The smallest losses go first.
    while (JSON.stringify(answer).length > MAX_CHARS) {
      pages?.pop()
      queries?.pop()
    }
    return answer
  },
})
