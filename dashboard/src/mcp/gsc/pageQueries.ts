import { z } from 'zod'

import { ensureGsc } from '@/lib/planner/gsc'
import { readGsc } from '@/lib/planner/readGsc'

import { offsetOf, page, paging } from '../result'
import { defineTool, ToolError } from '../tool'
import * as gsc from './shared'

export const pageQueries = defineTool({
  name: 'gsc_page_queries',
  title: 'Queries of a page',
  description:
    'The Google searches that led to one page, or the pages that one search led to. Give page or query, not both. Google leaves out rare queries, so the rows add up to less than the total of the page. ctr is a fraction, 0.05 is 5%.',
  input: z.object({
    site_url: gsc.siteUrl,
    ...gsc.range,
    page: gsc.dimensionValue.optional().describe('The full URL, exactly as Search Console has it.'),
    query: gsc.dimensionValue.optional().describe('The search, in lower case as Google saves it.'),
    search_type: gsc.searchType,
    ...paging,
  }),
  run: async (args, context) => {
    const property = await gsc.gscProperty(context, args.site_url)
    if (Boolean(args.page) === Boolean(args.query)) {
      throw new ToolError('Give either page or query.')
    }
    const { from, to } = gsc.resolveRange(args)
    const offset = offsetOf(args)
    const [given, wanted] = args.page ? (['page', 'query'] as const) : (['query', 'page'] as const)
    const need = {
      ...gsc.needOf(context, property, args.search_type, { from, to }),
      dataset: 'query_page' as const,
    }
    const origin = await ensureGsc(context.payload, need)
    context.log.source = origin.source
    const rows = await readGsc(context.payload, need, {
      by: [wanted],
      filters: [{ dimension: given, operator: 'equals', expression: args[given]! }],
      limit: args.row_limit + 1,
      offset,
    })
    const { search_type } = args
    const body = { start_date: from, end_date: to, search_type, [given]: args[given] }
    return page(args, body, rows, [origin])
  },
})
