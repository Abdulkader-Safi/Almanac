import 'dotenv/config'
import { defineConfig, devices } from '@playwright/test'

// The tests need an empty database, so they get their own, and a production server on a free port
// next to `pnpm dev`.
const port = 3100
const url = new URL(process.env.DATABASE_URL ?? 'postgres://almanac:almanac@127.0.0.1:5440/almanac')
url.pathname += '_e2e_test'

const env = {
  ALMANAC_ADMIN_EMAIL: '', // the tests create the first admin on the page
  ALMANAC_ADMIN_PASSWORD: '',
  DATABASE_URL: url.href,
  PAYLOAD_SECRET: process.env.PAYLOAD_SECRET ?? 'test-secret',
  ALMANAC_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
  ALMANAC_PUBLIC_URL: `http://localhost:${port}`,
  GOOGLE_OAUTH_CLIENT_ID: '', // no test talks to Google
  GOOGLE_OAUTH_CLIENT_SECRET: '',
  SMTP_HOST: '127.0.0.1', // tests/e2e/mailbox.ts, so no real mail goes out
  SMTP_PORT: '3125',
  SMTP_USER: '',
  SMTP_FROM: 'almanac@example.com',
}

export default defineConfig({
  metadata: { env }, // for tests/e2e/seed.ts
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  timeout: 30_000,
  use: { baseURL: `http://localhost:${port}`, actionTimeout: 10_000, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    command: `pnpm payload migrate:fresh --force-accept-warning && pnpm build && pnpm start -p ${port}`,
    env,
    url: `http://localhost:${port}/api/users/init`,
    timeout: 180_000,
    reuseExistingServer: false,
  },
})
