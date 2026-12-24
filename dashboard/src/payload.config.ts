import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { isAdmin } from './access/isAdmin'
import { AuditLog } from './collections/auditLog'
import { GoogleConnections } from './collections/GoogleConnections'
import {
  Coverage,
  Ga4Rows,
  GscRows,
  QuotaUsage,
  ReportCache,
  UrlInspections,
} from './collections/history'
import { OAuthClients, OAuthCodes, OAuthTokens } from './collections/oauth'
import { Ga4Properties, GscProperties } from './collections/properties'
import { PushSubscriptions } from './collections/pushSubscriptions'
import { SyncRuns } from './collections/syncRuns'
import { UmamiConnections, UmamiProperties } from './collections/umami'
import { Users } from './collections/Users'
import { historyColumns } from './db/columns'
import { googleEndpoints } from './endpoints/google'
import { propertyEndpoints } from './endpoints/properties'
import { checkConnectionsTask } from './jobs/checkConnections'
import { cleanup } from './jobs/cleanup'
import { nightly } from './jobs/nightly'
import { sync } from './jobs/sync'
import { mailOn, smtp } from './lib/mail'
import { encryptionKey } from './lib/secrets'
import { seedAdmin } from './lib/seedAdmin'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { autoGenerate: false }, // the dashboard is our own pages, not Payload's admin
  },
  collections: [
    Users,
    GoogleConnections,
    GscProperties,
    Ga4Properties,
    OAuthClients,
    OAuthCodes,
    OAuthTokens,
    AuditLog,
    GscRows,
    Ga4Rows,
    Coverage,
    ReportCache,
    UrlInspections,
    QuotaUsage,
    SyncRuns,
    PushSubscriptions,
    UmamiConnections,
    UmamiProperties,
  ],
  ...(mailOn() && { email: nodemailerAdapter(smtp()) }),
  endpoints: [...googleEndpoints, ...propertyEndpoints],
  graphQL: { disable: true },
  i18n: {
    translations: {
      en: { error: { userEmailAlreadyRegistered: 'Another account already uses this email.' } },
    },
  },
  onInit: async (payload) => {
    encryptionKey()
    await seedAdmin(payload)
  },
  jobs: {
    tasks: [cleanup, checkConnectionsTask, nightly, sync],
    access: { run: isAdmin, queue: isAdmin, cancel: isAdmin },
  },
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    // Migrations only: dev-mode push rewrites the custom indexes on the metric tables.
    push: false,
    afterSchemaInit: [historyColumns],
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString: process.env.DATABASE_URL,
      // The usual 10 seconds is shorter than reading a page, so nearly every click had to connect anew.
      idleTimeoutMillis: 10 * 60 * 1000,
      // Five years of a big property is a million rows. With the usual 4 MB Postgres sorts them on disk,
      // and compiling the query (jit) costs more than it saves.
      options: '-c work_mem=64MB -c jit=off',
    },
  }),
})
