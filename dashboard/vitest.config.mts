import 'dotenv/config'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

// Tests wipe their database, so they never use the one in .env: same server, name plus "_test".
const url = new URL(process.env.DATABASE_URL ?? 'postgres://almanac:almanac@127.0.0.1:5440/almanac')
if (!url.pathname.endsWith('_test')) url.pathname += '_test'
process.env.DATABASE_URL = url.href
process.env.PAYLOAD_SECRET ??= 'test-secret'
process.env.ALMANAC_ENCRYPTION_KEY = Buffer.alloc(32).toString('base64')
process.env.ALMANAC_ADMIN_EMAIL = process.env.ALMANAC_ADMIN_PASSWORD = ''
process.env.SMTP_HOST = '' // a test never sends real mail

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    env: { DATABASE_URL: url.href, PAYLOAD_SECRET: process.env.PAYLOAD_SECRET },
    globalSetup: './tests/globalSetup.ts',
    include: ['tests/{unit,int}/**/*.spec.ts'],
    setupFiles: './tests/workerDatabase.ts',
    maxWorkers: 4, // each has its own database
    testTimeout: 20_000, // GitHub's machines are about three times slower than a laptop
  },
})
