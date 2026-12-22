import { z } from 'zod'

import { propertyKey } from '@/lib/propertyKey'
import type { Ga4Property, GscProperty } from '@/payload-types'

import { defineTool } from './tool'

const history = (p: GscProperty | Ga4Property) =>
  p.historyFrom && p.historyTo ? { from: p.historyFrom, to: p.historyTo } : null

export const listMyProperties = defineTool({
  name: 'list_my_properties',
  title: 'List my properties',
  description:
    'Lists the Google Search Console (GSC) and Google Analytics 4 (GA4) properties this user can ask about, with the first and last date of saved history for each. Call it first: the other tools take site_url for GSC and property_id for GA4 exactly as they appear here. History is null when nothing is saved yet.',
  input: z.object({}),
  run: async (_, { payload, scope, log }) => {
    const only = (ids: number[]) =>
      ({ where: { id: { in: ids } }, pagination: false, depth: 0 }) as const
    const [gsc, ga4] = await Promise.all([
      payload.find({ collection: 'gsc-properties', sort: 'siteUrl', ...only(scope.gscIds) }),
      payload.find({ collection: 'ga4-properties', sort: 'displayName', ...only(scope.ga4Ids) }),
    ])
    log.properties = [...gsc.docs, ...ga4.docs].map(propertyKey)
    log.source = 'history'
    return {
      gsc: gsc.docs.map((p) => ({
        site_url: p.siteUrl,
        type: p.propertyType,
        history: history(p),
      })),
      ga4: ga4.docs.map((p) => ({
        property_id: p.propertyId.replace('properties/', ''),
        name: p.displayName,
        account: p.accountName ?? null,
        time_zone: p.timeZone ?? null,
        currency: p.currencyCode ?? null,
        history: history(p),
      })),
      ...(!gsc.docs.length &&
        !ga4.docs.length && {
          note: 'No property is assigned to this user yet. Their Almanac admin can assign one.',
        }),
    }
  },
})
