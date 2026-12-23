import config from '@payload-config'
import { getPayload } from 'payload'

import { mailOn, mailProblem, send, type Email } from '../src/lib/mail'

// Sends one of each email with made-up content, to look at the designs in a real mail app:
// pnpm emails you@example.com. Uses the SMTP settings in .env.
const to = process.argv.find((arg) => arg.includes('@') && !arg.includes('/'))
if (!to || !mailOn()) {
  console.error('Fill in the SMTP settings in .env, then: pnpm emails you@example.com')
  process.exit(1)
}
const url = 'https://almanac.example.com/admin'
const at = '23 Dec 2026, 10:42'
const sync = { source: 'Search Console', lastSyncAt: at, propertyUrl: url }
const request = { appName: 'Claude', userEmail: 'noor@shop.example', lastAt: at }
const emails: Email[] = [
  {
    name: 'reset-password',
    data: {
      name: 'Noor',
      email: to,
      resetUrl: `https://almanac.example.com/reset-password?token=${'0a1b'.repeat(10)}`,
      expiresIn: '1 hour',
    },
  },
  {
    name: 'password-changed',
    data: { name: 'Noor', email: to, changedAt: at, resetPageUrl: url },
  },
  {
    name: 'connection-lost',
    data: {
      googleEmail: 'marketing@shop.example',
      reason: 'Google ended this login.',
      lastWorkedAt: at,
      stoppedCount: '12',
      propertyCount: '12 properties',
      connectionUrl: url,
    },
  },
  {
    name: 'sync-failed',
    data: {
      summary: '3 properties',
      whatNext:
        'The nightly sync tries only the last 10 days again. For a first backfill or a re-sync, open the property and press "Try again".',
      overviewUrl: url,
    },
    rows: [
      {
        ...sync,
        property: 'sc-domain:shop.example',
        kind: 'Nightly sync',
        reason: "The Search Console API didn't answer. Try again in a few minutes.",
      },
      {
        ...sync,
        property: 'Shop',
        source: 'Analytics',
        kind: 'First backfill',
        kindNote: 'First backfill. ',
        lastSyncAt: 'Never',
        reason:
          "Google doesn't allow reports about this property through its API. That is how it treats its demo properties.",
      },
      {
        ...sync,
        property: 'https://a-rather-long-address.shop.example/products/',
        kind: 'Re-sync',
        kindNote: 'Re-sync. ',
        reason: 'Google refused access to the Search Console API.',
      },
    ],
  },
  {
    name: 'requests-failed',
    data: {
      count: '14 requests',
      period: 'between 09:00 and 10:00',
      moreCount: '4',
      auditLogUrl: url,
    },
    rows: [
      {
        ...request,
        reason: 'Google took too long to answer.',
        property: 'sc-domain:shop.example',
        tool: 'gsc_search_analytics',
        times: '6 times',
      },
      {
        ...request,
        appName: 'ChatGPT',
        reason: "The Google Analytics API didn't answer. Try again in a few minutes.",
        property: 'Shop',
        tool: 'ga4_run_report',
        times: '1 time',
      },
    ],
  },
  { name: 'test-email', data: { email: to, sentAt: at } },
]
const payload = await getPayload({ config })
try {
  for (const email of emails) {
    await send(payload, to, email)
    console.log(`Sent ${email.name}`)
  }
} catch (error) {
  console.error(mailProblem(error))
  process.exit(1)
}
process.exit(0)
