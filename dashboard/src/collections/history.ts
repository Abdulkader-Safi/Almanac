import type { CollectionConfig, Field } from 'payload'

const never = () => false
/** Only server code reads and writes these, mostly through Drizzle. Column types are in db/columns.ts. */
const internal = {
  access: { read: never, create: never, update: never, delete: never },
  admin: { hidden: true },
  timestamps: false,
  lockDocuments: false,
} as const

/** "YYYY-MM-DD" in the source's time zone. Payload's own date field would add a time to it. */
export const plainDate = (name: string, required = false): Field => ({
  name,
  type: 'text',
  required,
})
const count = (name: string): Field => ({ name, type: 'number', required: true, defaultValue: 0 })
const source: Field = { name: 'source', type: 'select', required: true, options: ['gsc', 'ga4'] }
/** The id in gsc-properties or ga4-properties, depending on `source`. */
const propertyRef: Field = { name: 'propertyRef', type: 'number', required: true }
const fetchedAt: Field = { name: 'fetchedAt', type: 'date', required: true }
const property: Field = {
  name: 'property',
  type: 'relationship',
  relationTo: 'gsc-properties',
  required: true,
  index: false,
}

export const searchTypes = ['web', 'image', 'video', 'news', 'discover', 'googleNews'] as const
export const gscDatasets = ['total', 'query', 'page', 'country', 'device', 'query_page'] as const

/** Search Console numbers, one row per day and dimension value. */
export const GscRows: CollectionConfig = {
  ...internal,
  slug: 'gsc-rows',
  fields: [
    property,
    { name: 'searchType', type: 'select', required: true, options: [...searchTypes] },
    { name: 'dataset', type: 'select', required: true, options: [...gscDatasets] },
    plainDate('date', true),
    // '' when the dataset doesn't have it, never NULL, so the unique key works.
    ...['query', 'page', 'country', 'device'].map((name): Field => ({
      name,
      type: 'text',
      required: true,
      defaultValue: '',
    })),
    count('clicks'),
    count('impressions'),
    count('ctr'),
    count('position'),
  ],
}

export const ga4Datasets = [
  'total',
  'channel',
  'source_medium',
  'landing_page',
  'country',
  'device',
] as const

/** GA4 numbers, one row per day and dimension value. */
export const Ga4Rows: CollectionConfig = {
  ...internal,
  slug: 'ga4-rows',
  fields: [
    { ...property, relationTo: 'ga4-properties' } as Field,
    { name: 'dataset', type: 'select', required: true, options: [...ga4Datasets] },
    plainDate('date', true),
    { name: 'value', type: 'text', required: true, defaultValue: '' }, // '' for total
    count('activeUsers'),
    count('newUsers'),
    count('sessions'),
    count('engagedSessions'),
    count('screenPageViews'),
    count('keyEvents'),
    count('userEngagementDuration'), // seconds
  ],
}

/** One row per fetched date, even an empty one. That is how "no data" differs from "not fetched". */
export const Coverage: CollectionConfig = {
  ...internal,
  slug: 'coverage',
  fields: [
    source,
    propertyRef,
    { name: 'dataset', type: 'text', required: true }, // web:query_page for GSC, channel for GA4
    plainDate('date', true),
    fetchedAt,
    count('rowCount'),
    // Google's row limit was hit, so the day is incomplete.
    { name: 'truncated', type: 'checkbox', required: true, defaultValue: false },
  ],
}

/** Google's answers to requests the daily rows can't answer. */
export const ReportCache: CollectionConfig = {
  ...internal,
  slug: 'report-cache',
  fields: [
    source,
    propertyRef,
    {
      name: 'kind',
      type: 'select',
      required: true,
      options: ['report', 'metadata', 'sitemaps', 'sitemap', 'property_details', 'annotations'],
    },
    { name: 'requestHash', type: 'text', required: true },
    { name: 'request', type: 'json', required: true },
    plainDate('dateStart'),
    plainDate('dateEnd'),
    { name: 'result', type: 'json', required: true },
    fetchedAt,
    { name: 'final', type: 'checkbox', required: true, defaultValue: false }, // never fetched again
  ],
}

/** Every URL inspection, kept as history. */
export const UrlInspections: CollectionConfig = {
  ...internal,
  slug: 'url-inspections',
  fields: [
    property,
    { name: 'url', type: 'text', required: true },
    { name: 'verdict', type: 'text' },
    { name: 'coverageState', type: 'text' },
    { name: 'lastCrawlTime', type: 'date' },
    { name: 'result', type: 'json', required: true },
    fetchedAt,
  ],
}

/** What was asked of Google, per Pacific hour. */
export const QuotaUsage: CollectionConfig = {
  ...internal,
  slug: 'quota-usage',
  fields: [
    { ...source, options: ['gsc', 'ga4', 'gsc_inspect'] } as Field,
    propertyRef,
    plainDate('day', true),
    { name: 'hour', type: 'number', required: true },
    count('units'), // calls, inspections, or GA4 tokens
    count('syncUnits'), // the part used by sync
    count('errors'), // GA4 server errors, because Google blocks a project after 10 in an hour
    count('minute'), // the last minute of the hour with a call, and how many it had
    count('minuteUnits'),
  ],
}
