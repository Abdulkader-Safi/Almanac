import { z } from 'zod'

import { ensureGsc } from '@/lib/planner/gsc'
import { compareGsc } from '@/lib/planner/readGsc'

import { offsetOf, page, paging } from '../result'
import { defineTool } from '../tool'
import * as gsc from './shared'

export const comparePeriods = defineTool({
  name: 'gsc_compare_periods',
  title: 'Compare periods',
  description:
    'Two date ranges of a Google Search Console property side by side, as one total or for each query, page, country or device. The biggest changes in clicks come first. change is period_a minus period_b, so put the newer one in period_a. A lower position is better. The percentages are null when period_b has nothing.',
  input: z.object({
    site_url: gsc.siteUrl,
    period_a: gsc.period.describe('The period in question.'),
    period_b: gsc.period.describe('What to compare it with.'),
    dimension: z
      .enum(['query', 'page', 'country', 'device'])
      .optional()
      .describe('Leave it out to compare the totals.'),
    search_type: gsc.searchType,
    ...paging,
  }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await gsc.gscProperty(context, args.site_url)
    const a = gsc.resolveRange(args.period_a)
    const b = gsc.resolveRange(args.period_b)
    const offset = offsetOf(args)
    const need = {
      ...gsc.needOf(context, property, args.search_type, a),
      dataset: args.dimension ?? ('total' as const),
    }
    const origins = [await ensureGsc(payload, need), await ensureGsc(payload, { ...need, ...b })]
    const rows = await compareGsc(payload, need, b, {
      by: args.dimension,
      limit: args.row_limit + 1,
      offset,
    })
    const spell = ({ from, to }: typeof a) => ({ start_date: from, end_date: to })
    const body = { period_a: spell(a), period_b: spell(b), search_type: args.search_type }
    const answer = page(args, body, rows, origins, gsc.unfinished(a.to > b.to ? a.to : b.to))
    log.source = answer.meta.source
    return answer
  },
})
