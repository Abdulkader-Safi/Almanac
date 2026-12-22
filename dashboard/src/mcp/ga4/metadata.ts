import { z } from 'zod'

import { askGa4 } from '@/lib/planner/askGa4'
import { reasonOf } from '@/lib/planner/ensure'
import { report } from '@/lib/planner/reportCache'

import { saved } from '../gsc/shared'
import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as ga4 from './shared'

type Entry = {
  apiName?: string | null
  uiName?: string | null
  category?: string | null
  description?: string | null
  customDefinition?: boolean | null
}

export const metadata = defineTool({
  name: 'ga4_metadata',
  title: 'Google Analytics dimensions and metrics',
  description:
    'The dimensions and metrics ga4_run_report takes for a property, custom ones included. There are over 400, so search when you know what you are after: the answer then has descriptions too. Saved for 24 hours.',
  input: z.object({
    property_id: ga4.propertyId,
    search: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe('Words to look for in names and descriptions, such as "revenue".'),
    custom_only: z
      .boolean()
      .default(false)
      .describe("Only the property's own dimensions and metrics."),
  }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await ga4.ga4Property(context, args.property_id)
    const need = ga4.needFor(context, property)
    const name = `${property.propertyId}/metadata`
    const what = { source: 'ga4', propertyRef: property.id, kind: 'metadata', request: {} } as const
    const found = await report(payload, what, () =>
      askGa4(payload, need, ({ data }, options) => data.properties.getMetadata({ name }, options)),
    ).catch((error) => {
      throw new ToolError(reasonOf(error, need.signal, 'ga4'))
    })
    const origin = saved(found, need.signal, 'ga4')
    log.source = origin.source
    const words = args.search?.toLowerCase()
    const list = (entries: Entry[] = []) =>
      entries
        .filter(({ apiName, uiName, description, customDefinition }) => {
          if (args.custom_only && !customDefinition) return false
          return !words || `${apiName} ${uiName} ${description}`.toLowerCase().includes(words)
        })
        .map(({ apiName, uiName, category, description, customDefinition }) => ({
          name: apiName,
          label: uiName,
          category,
          ...(customDefinition && { custom: true }),
          ...((words || args.custom_only) && { description }),
        }))
    const { dimensions, metrics } = found.result
    return result({ dimensions: list(dimensions), metrics: list(metrics) }, [origin])
  },
})
