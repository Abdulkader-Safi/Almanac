import type { Endpoint } from 'payload'

import { auditEntries, auditFilters, csvHead, csvLine } from '../lib/auditLog'
import { forAdmins } from './connections'

/** Under /api/audit-log */
export const auditLogEndpoints: Endpoint[] = [
  {
    path: '/export.csv', // the same filters as the page
    method: 'get',
    handler: forAdmins(async ({ payload, url }) => {
      const batches = auditEntries(payload, auditFilters(new URL(url!).searchParams))
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start: (out) => out.enqueue(encoder.encode(csvHead)),
        async pull(out) {
          const { value, done } = await batches.next()
          if (done) out.close()
          else out.enqueue(encoder.encode(value.map(csvLine).join('')))
        },
        async cancel() {
          await batches.return(undefined)
        },
      })
      const name = `almanac-audit-${new Date().toISOString().slice(0, 10)}.csv`
      return new Response(body, {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="${name}"`,
          'cache-control': 'no-store',
        },
      })
    }),
  },
]
