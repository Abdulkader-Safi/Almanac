import config from '@payload-config'
import { getPayload } from 'payload'

import { isAdmin } from '@/access/isAdmin'

type Handler = (
  request: Request,
  context: { params: Promise<{ slug?: string[] }> },
) => Promise<Response>

/**
 * Keeps users out of all of `/api`, whatever a collection allows. Payload adds collections of its own
 * that let in everyone who is signed in, and a user has a session since the dashboard is open to them.
 * Only the daily renewal of that session stays. Without a session the endpoints decide, as before.
 */
export const adminApi =
  (handler: Handler): Handler =>
  async (request, context) => {
    const path = (await context.params).slug?.join('/')
    if (!(request.method === 'POST' && path === 'users/refresh-token')) {
      const { user } = await (await getPayload({ config })).auth({ headers: request.headers })
      if (user && !isAdmin({ req: { user } })) {
        return Response.json({ errors: [{ message: 'Admins only.' }] }, { status: 403 })
      }
    }
    return handler(request, context)
  }
