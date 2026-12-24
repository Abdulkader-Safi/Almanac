import type { TaskConfig } from 'payload'

import { checkConnections } from '../lib/google/connections'
import { checkUmami } from '../lib/umami/connections'

/** Hourly. Finds logins Google ended, and moves their properties to another connection. Looks at the Umami servers too. */
export const checkConnectionsTask: TaskConfig<'check-connections'> = {
  slug: 'check-connections',
  schedule: [{ cron: '10 * * * *', queue: 'default' }],
  handler: async ({ req }) => {
    await checkConnections(req.payload)
    await checkUmami(req.payload)
    return { output: {} }
  },
}
