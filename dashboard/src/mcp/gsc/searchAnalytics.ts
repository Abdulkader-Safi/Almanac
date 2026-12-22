import { z } from 'zod'

import { datasets, ensureGsc, mustSupport, type Dataset } from '@/lib/planner/gsc'
import { gscReport } from '@/lib/planner/gscReport'
import { readGsc, type Dimension, type Filter } from '@/lib/planner/readGsc'

import { offsetOf, page, paging } from '../result'
import { defineTool } from '../tool'
import * as gsc from './shared'

const dimensions = ['date', 'query', 'page', 'country', 'device', 'searchAppearance'] as const

/** The saved dataset with exactly these dimensions, if the rows can answer the question. */
export function datasetFor(asked: readonly string[], filters: Filter[]) {
  if (filters.some((filter) => filter.operator.endsWith('Regex'))) return // Google's own dialect
  const needed = new Set([...asked, ...filters.map((filter) => filter.dimension)])
  needed.delete('date')
  const all = Object.entries(datasets) as [Dataset, string[]][]
  return all.find(([, has]) => has.length === needed.size && has.every((d) => needed.has(d)))?.[0]
}

export const searchAnalytics = defineTool({
  name: 'gsc_search_analytics',
  title: 'Search analytics',
  description:
    "Clicks, impressions, CTR and average position from Google Search Console, broken down any way you like. Rows come with the most clicks first, or in date order when date is the only dimension. Don't add rows up to get a total: Google leaves out rare queries. Use gsc_performance_overview for totals. ctr is a fraction, 0.05 is 5%.",
  input: z.object({
    site_url: gsc.siteUrl,
    ...gsc.range,
    dimensions: z
      .array(z.enum(dimensions))
      .max(6)
      .default(['query'])
      .describe('What to break down by. Google allows searchAppearance only on its own.'),
    search_type: gsc.searchType,
    filters: z
      .array(
        z.object({
          dimension: z.enum(['query', 'page', 'country', 'device', 'searchAppearance']),
          operator: z
            .enum([
              'equals',
              'notEquals',
              'contains',
              'notContains',
              'includingRegex',
              'excludingRegex',
            ])
            .default('equals'),
          expression: gsc.dimensionValue.describe(
            'Countries are three letters (kwt), devices DESKTOP, MOBILE or TABLET. Regex is RE2.',
          ),
        }),
      )
      .max(20)
      .default([])
      .describe('A row has to pass all of them.'),
    ...paging,
  }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await gsc.gscProperty(context, args.site_url)
    const { from, to } = gsc.resolveRange(args)
    const { filters, search_type } = args
    const asked = [...new Set(args.dimensions)]
    mustSupport(search_type, [...asked, ...filters.map((filter) => filter.dimension)])
    const offset = offsetOf(args)
    const need = gsc.needOf(context, property, search_type, { from, to })
    const body = { start_date: from, end_date: to, search_type }

    const dataset = datasetFor(asked, filters)
    if (dataset) {
      const origin = await ensureGsc(payload, { ...need, dataset })
      log.source = origin.source
      const by = asked as Dimension[]
      const limit = args.row_limit + 1
      const rows = await readGsc(payload, { ...need, dataset }, { by, filters, limit, offset })
      return page(args, body, rows, [origin])
    }
    const { rows, origin } = await gscReport(payload, need, asked, filters)
    log.source = origin.source
    return page(args, body, rows.slice(offset), [origin])
  },
})
