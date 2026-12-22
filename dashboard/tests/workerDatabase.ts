import { createRequire } from 'node:module'

// The driver Payload uses. pnpm hides it from the app itself.
const { Client } = createRequire(createRequire(import.meta.url).resolve('@payloadcms/db-postgres'))(
  'pg',
)

// Runs before each test file: every worker has its own database, and every file starts with it empty.
process.env.DATABASE_URL += `_${process.env.VITEST_POOL_ID}`

const name = new URL(process.env.DATABASE_URL!).pathname
if (!/_test_\d+$/.test(name)) throw new Error(`${name} is not a test database`)
const client = new Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
const { rows } = await client.query(
  `select string_agg(format('%I', tablename), ', ') as tables from pg_tables
   where schemaname = 'public' and tablename <> 'payload_migrations'`,
)
await client.query(`truncate ${rows[0].tables} cascade`)
await client.end()
