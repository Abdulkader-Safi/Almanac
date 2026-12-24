// Payload's own file, with `adminApi` around each method. Keep it when Payload is updated.
import config from '@payload-config'
import '@payloadcms/next/css'
import {
  REST_DELETE,
  REST_GET,
  REST_OPTIONS,
  REST_PATCH,
  REST_POST,
  REST_PUT,
} from '@payloadcms/next/routes'

import { adminApi } from '@/lib/adminApi'

export const GET = adminApi(REST_GET(config))
export const POST = adminApi(REST_POST(config))
export const DELETE = adminApi(REST_DELETE(config))
export const PATCH = adminApi(REST_PATCH(config))
export const PUT = adminApi(REST_PUT(config))
export const OPTIONS = REST_OPTIONS(config)
