import type { Endpoint } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { discoverProperties } from '../lib/google/discover'

/** POST /api/google-connections/:id/refresh-properties */
export const refreshProperties: Endpoint = {
  path: '/:id/refresh-properties',
  method: 'post',
  handler: async (req) => {
    if (!isAdmin({ req })) return Response.json({ error: 'Admins only.' }, { status: 403 })
    return Response.json(await discoverProperties(req.payload, Number(req.routeParams?.id)))
  },
}
