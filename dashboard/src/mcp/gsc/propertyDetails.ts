import { z } from 'zod'

import { defineTool } from '../tool'
import { result } from '../result'
import * as gsc from './shared'

export const gscPropertyDetails = defineTool({
  name: 'gsc_property_details',
  title: 'Search Console property details',
  description:
    'The type of a Google Search Console property, the permission Almanac has on it, and the first and last date of saved history. History is null when nothing is saved yet. Asking about older dates that Google still has (16 months) fetches and saves them.',
  input: z.object({ site_url: gsc.siteUrl }),
  run: async (args, context) => {
    const property = await gsc.gscProperty(context, args.site_url)
    context.log.source = 'history'
    const { historyFrom, historyTo, access, activeConnection } = property
    const used = access?.find((one) => one.connection === activeConnection)
    return result(
      {
        site_url: property.siteUrl,
        type: property.propertyType,
        permission: used?.permissionLevel ?? null,
        history: historyFrom && historyTo ? { from: historyFrom, to: historyTo } : null,
      },
      [gsc.saved({ fetchedAt: new Date(property.updatedAt), dataThrough: historyTo ?? null })],
      activeConnection ? [] : ['No connected Google account can read this property right now.'],
    )
  },
})
