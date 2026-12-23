import type { analyticsadmin_v1alpha } from 'googleapis/build/src/apis/analyticsadmin'
import { z } from 'zod'

import { askGa4 } from '@/lib/planner/askGa4'
import { reasonOf } from '@/lib/planner/ensure'
import { report } from '@/lib/planner/reportCache'

import { resolveRange, saved } from '../gsc/shared'
import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as ga4 from './shared'

export type Annotation =
  analyticsadmin_v1alpha.Schema$GoogleAnalyticsAdminV1alphaReportingDataAnnotation
const text = (date?: analyticsadmin_v1alpha.Schema$GoogleTypeDate) =>
  [
    String(date?.year).padStart(4, '0'),
    ...[date?.month, date?.day].map((n) => String(n).padStart(2, '0')),
  ].join('-')

/** What Google saved, in plain fields, the newest first. */
export const readAnnotations = (all: Annotation[]) =>
  all
    .map(({ title, description, annotationDate, annotationDateRange: range, systemGenerated }) => ({
      start_date: text(annotationDate ?? range?.startDate),
      end_date: text(annotationDate ?? range?.endDate),
      title: title ?? null,
      description: description ?? null,
      by_google: Boolean(systemGenerated),
    }))
    .sort((a, b) => b.start_date.localeCompare(a.start_date))

export const annotations = defineTool({
  name: 'ga4_annotations',
  title: 'Google Analytics annotations',
  description:
    'Notes that people, or Google itself, put on dates in Google Analytics, such as a launch or a tracking change. Look here when numbers jump. Saved for 24 hours.',
  input: z.object({
    property_id: ga4.propertyId,
    start_date: z.string().max(20).default('365daysAgo').describe('YYYY-MM-DD or NdaysAgo.'),
    end_date: z.string().max(20).default('today').describe('YYYY-MM-DD, today or yesterday.'),
  }),
  run: async (args, context) => {
    const { payload, log } = context
    const property = await ga4.ga4Property(context, args.property_id)
    const { from, to } = resolveRange(args, ga4.zoneOf(property))
    const need = ga4.needFor(context, property)
    const what = { source: 'ga4', propertyRef: property.id, kind: 'annotations' } as const
    const found = await report(payload, { ...what, request: {} }, async () => {
      const all: Annotation[] = []
      let pageToken: string | undefined
      do {
        const page = await askGa4(payload, need, ({ admin }, options) =>
          admin.properties.reportingDataAnnotations.list(
            { parent: property.propertyId, pageSize: 200, pageToken },
            options,
          ),
        )
        all.push(...(page.reportingDataAnnotations ?? []))
        pageToken = page.nextPageToken || undefined
      } while (pageToken)
      return { all }
    }).catch((error) => {
      throw new ToolError(reasonOf(error, need.signal, 'ga4'))
    })
    const origin = saved(found, need.signal, 'ga4')
    log.source = origin.source
    const list = readAnnotations(found.result.all).filter(
      (one) => one.start_date <= to && one.end_date >= from,
    )
    return result({ start_date: from, end_date: to, annotations: list }, [origin])
  },
})
