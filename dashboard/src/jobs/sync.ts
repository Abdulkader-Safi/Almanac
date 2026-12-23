import type { TaskConfig } from 'payload'

import { sendAlerts } from '../lib/alerts'
import { runDue } from '../lib/sync/work'

/** Every minute. Works on the queued sync runs for up to four minutes, then lets other jobs in and emails what failed. */
export const sync: TaskConfig<'sync'> = {
  slug: 'sync',
  schedule: [{ cron: '* * * * *', queue: 'default' }],
  handler: async ({ req }) => {
    await runDue(req.payload, 4 * 60_000)
    await sendAlerts(req.payload)
    return { output: {} }
  },
}
