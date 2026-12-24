import type { Endpoint, PayloadRequest } from 'payload'

import { umamiLink } from '../lib/umami/client'
import { connectUmami, refreshUmami, removeUmami } from '../lib/umami/connections'
import { forAdmins } from './connections'

const refuse = (error: string, status = 400) => Response.json({ error }, { status })
const find = ({ payload, routeParams }: PayloadRequest) =>
  payload.findByID({
    collection: 'umami-connections',
    id: Number(routeParams?.id) || 0,
    depth: 0,
    disableErrors: true,
  })

/** Under /api/umami-connections */
export const umamiEndpoints: Endpoint[] = [
  {
    path: '/connect', // { name, url, key }. Also gives a known server a new key.
    method: 'post',
    handler: forAdmins(async (req) => {
      const body = await req.json?.().catch(() => null)
      const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
      const [name, key] = [text(body?.name), text(body?.key)]
      const link = umamiLink(text(body?.url).slice(0, 2_048))
      if ('error' in link) return refuse(link.error)
      if (!name || name.length > 100) return refuse('Give it a name of up to 100 characters.')
      // Visible ASCII only: anything else can't be in a header.
      if (!/^[!-~]{1,2000}$/.test(key)) return refuse('Paste the API key from Umami.')
      try {
        return Response.json(
          await connectUmami(req.payload, { name, url: link.url, key }, req.user!),
        )
      } catch (error) {
        if (error instanceof Error && error.name === 'UmamiError') return refuse(error.message)
        throw error
      }
    }),
  },
  {
    path: '/:id/refresh',
    method: 'post',
    handler: forAdmins(async (req) => {
      const connection = await find(req)
      if (!connection) return refuse('No such connection.', 404)
      const { error, added } = await refreshUmami(req.payload, connection)
      return error ? refuse(error) : Response.json({ added })
    }),
  },
  {
    path: '/:id/remove',
    method: 'post',
    handler: forAdmins(async (req) => {
      const connection = await find(req)
      if (!connection) return refuse('No such connection.', 404)
      await removeUmami(req.payload, connection, req.user!)
      return Response.json({ ok: true })
    }),
  },
]
