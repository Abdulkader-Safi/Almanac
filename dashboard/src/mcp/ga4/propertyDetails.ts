import { z } from 'zod'

import { askGa4 } from '@/lib/planner/askGa4'
import { reasonOf } from '@/lib/planner/ensure'
import { report } from '@/lib/planner/reportCache'

import { saved } from '../gsc/shared'
import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as ga4 from './shared'

export const ga4PropertyDetails = defineTool({
  name: 'ga4_property_details',
  title: 'Google Analytics property details',
  description:
    'Name, time zone, currency and data streams (websites and apps) of a Google Analytics 4 property, and the first and last date of saved history. Saved for 24 hours.',
  input: z.object({ property_id: ga4.propertyId }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await ga4.ga4Property(context, args.property_id)
    const need = ga4.needFor(context, property)
    const { propertyId: name, historyFrom, historyTo } = property
    const what = { source: 'ga4', propertyRef: property.id, kind: 'property_details' } as const
    const found = await report(payload, { ...what, request: {} }, async () => {
      const [details, streams] = await Promise.all([
        askGa4(payload, need, ({ admin }, options) => admin.properties.get({ name }, options)),
        askGa4(payload, need, ({ admin }, options) =>
          admin.properties.dataStreams.list({ parent: name, pageSize: 200 }, options),
        ),
      ])
      return { details, streams: streams.dataStreams ?? [] }
    }).catch((error) => {
      throw new ToolError(reasonOf(error, need.signal, 'ga4'))
    })
    const origin = saved(found, need.signal, 'ga4')
    log.source = origin.source
    const { details, streams } = found.result
    return result(
      {
        property_id: name.replace('properties/', ''),
        name: details.displayName ?? null,
        account: property.accountName ?? null,
        time_zone: details.timeZone ?? null,
        currency: details.currencyCode ?? null,
        industry: details.industryCategory ?? null,
        created: details.createTime ?? null,
        streams: streams.map((stream) => ({
          name: stream.displayName ?? null,
          type: stream.type ?? null,
          url: stream.webStreamData?.defaultUri ?? null,
          measurement_id: stream.webStreamData?.measurementId ?? null,
          app_id:
            stream.androidAppStreamData?.packageName ?? stream.iosAppStreamData?.bundleId ?? null,
        })),
        history: historyFrom && historyTo ? { from: historyFrom, to: historyTo } : null,
      },
      [origin],
    )
  },
})
