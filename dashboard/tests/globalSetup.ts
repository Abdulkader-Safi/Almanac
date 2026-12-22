import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import type { TestProject } from 'vitest/node'

// The driver Payload uses. pnpm hides it from the app itself.
const { Client } = createRequire(createRequire(import.meta.url).resolve('@payloadcms/db-postgres'))(
  'pg',
)

/** Creates the test database if it is missing, empties it, runs every migration, and copies it for each worker. */
export default async function setup({ config }: TestProject) {
  const url = new URL(process.env.DATABASE_URL!)
  const name = url.pathname.slice(1)
  if (!/^\w+_test$/.test(name)) {
    throw new Error('Refusing to wipe a database whose name does not end in _test')
  }
  execFileSync('pnpm', ['payload', 'migrate:fresh', '--force-accept-warning'], { stdio: 'pipe' })

  url.pathname = '/postgres'
  const db = new Client({ connectionString: url.href })
  await db.connect()
  for (let worker = 1; worker <= Number(config.maxWorkers); worker++) {
    await db.query(`drop database if exists "${name}_${worker}" with (force)`)
    await db.query(`create database "${name}_${worker}" template "${name}"`)
  }
  await db.end()
}
