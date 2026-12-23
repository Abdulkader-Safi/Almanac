import { z } from 'zod'

import { searchTypes } from '@/collections/history'
import { datasets, ensureGsc, mustSupport, type Dataset } from '@/lib/planner/gsc'
import { gscReport } from '@/lib/planner/gscReport'
import { readGsc, type Dimension, type Filter } from '@/lib/planner/readGsc'

import { offsetOf, page, paging } from '../result'
import { defineTool, ToolError } from '../tool'
import * as gsc from './shared'

const dimensions = ['date', 'query', 'page', 'country', 'device', 'searchAppearance'] as const

/** The first day Google has numbers for its AI answers. */
const AI_SINCE = '2026-05-18'
const aiTypes = ['web', 'webMultimodal', 'discover']

/** Says in words what Google would refuse. */
function mustSupportAi(searchType: string, dimensions: string[]) {
  if (!aiTypes.includes(searchType)) {
    throw new ToolError(`Google has AI results only for these search types: ${aiTypes.join(', ')}.`)
  }
  if (dimensions.some((name) => name === 'query' || name === 'searchAppearance')) {
    throw new ToolError(
      "Google doesn't say which queries led to its AI results. Use page, country, device or date.",
    )
  }
}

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
    "Clicks, impressions, CTR and average position from Google Search Console, broken down any way you like. Rows come with the most clicks first, or in date order when date is the only dimension. Don't add rows up to get a total: Google leaves out rare queries. Use gsc_performance_overview for totals. ctr is a fraction, 0.05 is 5%. For AI Overviews and AI Mode, set scope to generativeAi: clicks and impressions by page, country, device or date, without queries or position.",
  input: z.object({
    site_url: gsc.siteUrl,
    ...gsc.range,
    dimensions: z
      .array(z.enum(dimensions))
      .max(6)
      .optional()
      .describe(
        'What to break down by. Left out: query, or page for AI results. An empty list gives one total. Google allows searchAppearance only on its own.',
      ),
    search_type: z
      .enum([...searchTypes, 'webMultimodal'])
      .default('web')
      .describe(
        'Which Google search: web, image, video, news (the News tab), discover, googleNews or webMultimodal (Google Lens and Circle to Search).',
      ),
    scope: z
      .enum(['overall', 'generativeAi'])
      .default('overall')
      .describe(
        `overall is everything, AI results included. generativeAi is only what Google's AI answers brought, since ${AI_SINCE}, for web, webMultimodal and discover.`,
      ),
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
    const ai = args.scope === 'generativeAi'
    const asked = [...new Set(args.dimensions ?? [ai ? 'page' : 'query'])]
    const used = [...asked, ...filters.map((filter) => filter.dimension)]
    if (ai) mustSupportAi(search_type, used)
    mustSupport(search_type, used)
    const offset = offsetOf(args)
    const need = { ...gsc.needFor(context, property), from, to }
    const body = { start_date: from, end_date: to, search_type, ...(ai && { scope: args.scope }) }

    const dataset = datasetFor(asked, filters)
    if (dataset && !ai && search_type !== 'webMultimodal') {
      const daily = { ...need, searchType: search_type, dataset }
      const origin = await ensureGsc(payload, daily)
      log.source = origin.source
      const by = asked as Dimension[]
      const limit = args.row_limit + 1
      const rows = await readGsc(payload, daily, { by, filters, limit, offset })
      return page(args, body, rows, [origin])
    }
    const { rows, origin } = await gscReport(
      payload,
      { ...need, searchType: search_type, ...(ai && { scope: 'generativeAi' as const }) },
      asked,
      filters,
    )
    log.source = origin.source
    const notes = ai && from < AI_SINCE ? [`Google has AI results only since ${AI_SINCE}.`] : []
    return page(args, body, rows.slice(offset), [origin], notes)
  },
})
