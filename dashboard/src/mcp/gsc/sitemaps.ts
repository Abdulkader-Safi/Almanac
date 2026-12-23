import type { searchconsole_v1 } from 'googleapis/build/src/apis/searchconsole'
import { z } from 'zod'

import { askGsc } from '@/lib/planner/askGsc'
import { reasonOf } from '@/lib/planner/ensure'
import { report } from '@/lib/planner/reportCache'
import type { GscProperty } from '@/payload-types'

import { result } from '../result'
import { defineTool, ToolError } from '../tool'
import * as gsc from './shared'

/** Google sends counts as text, and an `indexed` count that it no longer keeps up. */
const plain = (sitemap: searchconsole_v1.Schema$WmxSitemap) => ({
  sitemap_url: sitemap.path,
  type: sitemap.type ?? null,
  is_index: Boolean(sitemap.isSitemapsIndex),
  is_pending: Boolean(sitemap.isPending),
  submitted: sitemap.lastSubmitted ?? null,
  last_read: sitemap.lastDownloaded ?? null,
  errors: Number(sitemap.errors ?? 0),
  warnings: Number(sitemap.warnings ?? 0),
  urls: (sitemap.contents ?? []).map(({ type, submitted }) => ({
    type,
    count: Number(submitted ?? 0),
  })),
})

/** The sitemaps Search Console knows for a property, asked once a day. */
export const knownSitemaps = (
  { payload }: gsc.Context,
  property: GscProperty,
  need: ReturnType<typeof gsc.needFor>,
) =>
  report(payload, { source: 'gsc', propertyRef: property.id, kind: 'sitemaps', request: {} }, () =>
    askGsc(payload, need, 'gsc', (api, options) =>
      api.sitemaps.list({ siteUrl: property.siteUrl }, options),
    ),
  ).catch((error) => {
    throw new ToolError(reasonOf(error, need.signal))
  })

export const listSitemaps = defineTool({
  name: 'gsc_list_sitemaps',
  title: 'List sitemaps',
  description:
    'The sitemaps of a Google Search Console property, with when Google last read each one, its errors and warnings, and how many URLs it lists. Saved for 24 hours.',
  input: z.object({ site_url: gsc.siteUrl }),
  run: async (args, context) => {
    const property = await gsc.gscProperty(context, args.site_url)
    const need = gsc.needFor(context, property)
    const found = await knownSitemaps(context, property, need)
    const origin = gsc.saved(found, need.signal)
    context.log.source = origin.source
    return result({ sitemaps: (found.result.sitemap ?? []).map(plain) }, [origin])
  },
})

export const sitemapDetails = defineTool({
  name: 'gsc_sitemap_details',
  title: 'Sitemap details',
  description:
    'One sitemap of a Google Search Console property: when Google last read it, its errors and warnings, and how many URLs it lists. Saved for 24 hours.',
  input: z.object({
    site_url: gsc.siteUrl,
    sitemap_url: gsc.webUrl.describe('The full address, as gsc_list_sitemaps gives it.'),
  }),
  run: async (args, context) => {
    const property = await gsc.gscProperty(context, args.site_url)
    const need = gsc.needFor(context, property)
    const request = { sitemap_url: args.sitemap_url }
    const what = { source: 'gsc', propertyRef: property.id, kind: 'sitemap', request } as const
    const found = await report(context.payload, what, () =>
      askGsc(context.payload, need, 'gsc', (api, options) =>
        api.sitemaps.get({ siteUrl: property.siteUrl, feedpath: args.sitemap_url }, options),
      ),
    ).catch((error) => {
      if ((error as { status?: number } | null)?.status === 404) {
        throw new ToolError('Search Console has no sitemap at this address for this property.')
      }
      throw new ToolError(reasonOf(error, need.signal))
    })
    const origin = gsc.saved(found, need.signal)
    context.log.source = origin.source
    return result({ sitemap: plain(found.result) }, [origin])
  },
})
