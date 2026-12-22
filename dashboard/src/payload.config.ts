import { postgresAdapter } from '@payloadcms/db-postgres'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { isAdmin } from './access/isAdmin'
import { AuditLog } from './collections/auditLog'
import { GoogleConnections } from './collections/GoogleConnections'
import { OAuthClients, OAuthCodes, OAuthTokens } from './collections/oauth'
import { Ga4Properties, GscProperties } from './collections/properties'
import { Users } from './collections/Users'
import { googleEndpoints } from './endpoints/google'
import { checkConnectionsTask } from './jobs/checkConnections'
import { cleanup } from './jobs/cleanup'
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
  ],
  endpoints: googleEndpoints,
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
    tasks: [cleanup, checkConnectionsTask],
    access: { run: isAdmin, queue: isAdmin, cancel: isAdmin },
  },
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    // Migrations only: dev-mode push rewrites the custom indexes on the metric tables.
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: { connectionString: process.env.DATABASE_URL },
  }),
})
