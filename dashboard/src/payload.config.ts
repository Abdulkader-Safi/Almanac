import { postgresAdapter } from '@payloadcms/db-postgres'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { isAdmin } from './access/isAdmin'
import { Users } from './collections/Users'
import { cleanup } from './jobs/cleanup'
import { seedAdmin } from './lib/seedAdmin'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { autoGenerate: false }, // the dashboard is our own pages, not Payload's admin
  },
  collections: [Users],
  graphQL: { disable: true },
  onInit: seedAdmin,
  jobs: {
    tasks: [cleanup],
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
