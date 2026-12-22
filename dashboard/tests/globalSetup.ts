import { execFileSync } from 'node:child_process'

/** Creates the test database if it is missing, empties it and runs every migration. */
export default function setup() {
  if (!new URL(process.env.DATABASE_URL!).pathname.endsWith('_test')) {
    throw new Error('Refusing to wipe a database whose name does not end in _test')
  }
  execFileSync('pnpm', ['payload', 'migrate:fresh', '--force-accept-warning'], { stdio: 'pipe' })
}
