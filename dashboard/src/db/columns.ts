import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import {
  date,
  doublePrecision,
  index,
  integer,
  text,
  uniqueIndex,
} from '@payloadcms/db-postgres/drizzle/pg-core'

type Hook = NonNullable<PostgresAdapter['afterSchemaInit']>[number]

const plain = (name: string) => date(name, { mode: 'string' })
const whole = (name: string) => integer(name).notNull().default(0)

/**
 * Payload stores every number as `numeric` and has no plain date. The history tables hold millions of
 * rows, so they get the small types, and the keys that upserts need.
 */
export const historyColumns: Hook = ({ schema, extendTable }) => {
  const t = schema.tables
  extendTable({
    table: t.gsc_rows,
    columns: {
      date: plain('date').notNull(),
      clicks: whole('clicks'),
      impressions: whole('impressions'),
      ctr: doublePrecision('ctr').notNull().default(0),
      position: doublePrecision('position').notNull().default(0),
      // Postgres can't index text over 2,704 bytes, and real page URLs get longer.
      rowKey: text('row_key')
        .notNull()
        .generatedAlwaysAs(
          sql`md5(query || chr(31) || page || chr(31) || country || chr(31) || device)`,
        ),
    },
    // Reads use this one too: they filter on its first columns.
    extraConfig: (c) => ({
      key: uniqueIndex('gsc_rows_key').on(c.property, c.searchType, c.dataset, c.date, c.rowKey),
    }),
  })
  extendTable({
    table: t.ga4_rows,
    columns: {
      date: plain('date').notNull(),
      activeUsers: whole('active_users'),
      newUsers: whole('new_users'),
      sessions: whole('sessions'),
      engagedSessions: whole('engaged_sessions'),
      screenPageViews: whole('screen_page_views'),
      // Google may share one key event between channels, so this can be a fraction.
      keyEvents: doublePrecision('key_events').notNull().default(0),
      userEngagementDuration: doublePrecision('user_engagement_duration').notNull().default(0),
      rowKey: text('row_key')
        .notNull()
        .generatedAlwaysAs(sql`md5(value)`), // long URLs, as above
    },
    extraConfig: (c) => ({
      key: uniqueIndex('ga4_rows_key').on(c.property, c.dataset, c.date, c.rowKey),
    }),
  })
  extendTable({
    table: t.coverage,
    columns: {
      propertyRef: integer('property_ref').notNull(),
      date: plain('date').notNull(),
      rowCount: whole('row_count'),
    },
    extraConfig: (c) => ({
      key: uniqueIndex('coverage_key').on(c.source, c.propertyRef, c.dataset, c.date),
    }),
  })
  extendTable({
    table: t.report_cache,
    columns: {
      propertyRef: integer('property_ref').notNull(),
      dateStart: plain('date_start'),
      dateEnd: plain('date_end'),
    },
    extraConfig: (c) => ({
      key: uniqueIndex('report_cache_key').on(c.source, c.propertyRef, c.requestHash),
    }),
  })
  extendTable({
    table: t.url_inspections,
    columns: {
      urlKey: text('url_key')
        .notNull()
        .generatedAlwaysAs(sql`md5(url)`), // long URLs, as above
    },
    extraConfig: (c) => ({
      key: index('url_inspections_key').on(c.property, c.urlKey, c.fetchedAt),
    }),
  })
  extendTable({
    table: t.quota_usage,
    columns: {
      propertyRef: integer('property_ref').notNull(),
      day: plain('day').notNull(),
      hour: integer('hour').notNull(),
      units: whole('units'),
      syncUnits: whole('sync_units'),
      errors: whole('errors'),
      minute: whole('minute'),
      minuteUnits: whole('minute_units'),
    },
    extraConfig: (c) => ({
      key: uniqueIndex('quota_usage_key').on(c.source, c.propertyRef, c.day, c.hour),
    }),
  })
  extendTable({
    table: t.sync_runs,
    columns: {
      propertyRef: integer('property_ref').notNull(),
      dateStart: plain('date_start').notNull(),
      dateEnd: plain('date_end').notNull(),
      progress: whole('progress'),
      googleCalls: whole('google_calls'),
      attempts: whole('attempts'),
    },
  })
  for (const table of [t.gsc_properties, t.ga4_properties]) {
    extendTable({
      table,
      columns: { historyFrom: plain('history_from'), historyTo: plain('history_to') },
    })
  }
  return schema
}
