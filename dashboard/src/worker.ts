import config from '@payload-config'
import { getPayload } from 'payload'

import { prepareWorker } from './lib/sync/start'

// Runs once, before `payload jobs:run`. See the worker in docker-compose.yml.
await prepareWorker(await getPayload({ config }))
process.exit(0)
