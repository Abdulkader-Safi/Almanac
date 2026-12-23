import { Cron } from 'croner'
import type { TaskConfig } from 'payload'

import { queueNightly } from '../lib/sync/runs'

const cron = () => process.env.ALMANAC_SYNC_CRON || '0 3 * * *'

export const zone = () => process.env.ALMANAC_SYNC_TZ || 'Asia/Kuwait'

/** "11:00" and "Kuwait": a moment on the clock of the sync's time zone. */
export const inSyncZone = (at: Date) => ({
  time: at.toLocaleTimeString('sv-SE', { timeZone: zone(), timeStyle: 'short' }),
  place: zone().split('/').at(-1)!.replaceAll('_', ' '),
})

/** The schedule for people: the time when it is once a day, and the next run for any other. */
export const nightlyTime = () => {
  const next = nextNightly()
  return { next, time: inSyncZone(next).time, daily: /^\d+ \d+ \* \* \*$/.test(cron().trim()) }
}

/** The next nightly sync after `after`, or after now. Throws when the settings make no sense. */
export function nextNightly(after = new Date()) {
  return new Cron(cron(), { timezone: zone() }).nextRun(after)!
}

/** When the last two nightly syncs were due, newest first. */
export const lastNights = () => new Cron(cron(), { timezone: zone() }).previousRuns(2)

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
