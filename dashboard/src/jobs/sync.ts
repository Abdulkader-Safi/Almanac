import type { TaskConfig } from 'payload'

import { runDue } from '../lib/sync/work'

/** Every minute. Works on the queued sync runs for up to four minutes, then lets other jobs in. */
export const sync: TaskConfig<'sync'> = {
  slug: 'sync',
  schedule: [{ cron: '* * * * *', queue: 'default' }],
  handler: async ({ req }) => {
    await runDue(req.payload, 4 * 60_000)
    return { output: {} }
  },
}
