import { Cron } from 'croner'
import type { TaskConfig } from 'payload'

import { queueNightly } from '../lib/sync/runs'

const cron = () => process.env.ALMANAC_SYNC_CRON || '0 3 * * *'

/** The next nightly sync after `after`, or after now. Throws when the settings make no sense. */
export function nextNightly(after = new Date()) {
  const timezone = process.env.ALMANAC_SYNC_TZ || 'Asia/Kuwait'
  return new Cron(cron(), { timezone }).nextRun(after)!
}

/** Puts every property that is on in line for its last 10 days. The `sync` job does the work. */
export const nightly: TaskConfig<'nightly'> = {
  slug: 'nightly',
  schedule: [
    {
      cron: cron(),
      queue: 'default',
      hooks: {
        // Payload reads the schedule in the server's own time zone, so the time is worked out here.
        beforeSchedule: async ({ defaultBeforeSchedule, ...args }) => {
          const tasks: Record<string, { lastScheduledRun?: string }> =
            args.jobStats?.stats?.scheduledRuns?.queues?.default?.tasks ?? {}
          const last = tasks.nightly?.lastScheduledRun
          return {
            ...(await defaultBeforeSchedule({ ...args, defaultBeforeSchedule })),
            waitUntil: nextNightly(last ? new Date(last) : undefined),
          }
        },
      },
    },
  ],
  handler: async ({ req }) => {
    await queueNightly(req.payload)
    return { output: {} }
  },
}
