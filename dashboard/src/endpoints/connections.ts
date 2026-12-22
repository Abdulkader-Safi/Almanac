import type { Endpoint, PayloadHandler } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { parseServiceAccountKey, serviceAccountAuth } from '../lib/google/auth'
import { disconnect, saveConnection } from '../lib/google/connections'
import { discoverProperties } from '../lib/google/discover'
import { loginEnded } from '../lib/google/errors'
import { dataScopes } from '../lib/google/oauth'

export const forAdmins =
  (handler: PayloadHandler): PayloadHandler =>
  (req) =>
    isAdmin({ req }) ? handler(req) : Response.json({ error: 'Admins only.' }, { status: 403 })

/** Under /api/google-connections */
export const connectionEndpoints: Endpoint[] = [
  {
    path: '/service-account', // the body is the JSON key file
    method: 'post',
    handler: forAdmins(async (req) => {
      const refuse = (error: string) => Response.json({ error }, { status: 400 })
      const text = (await req.text?.()) ?? ''
      let key = null
      try {
        if (text.length < 20_000) key = parseServiceAccountKey(JSON.parse(text))
      } catch {} // not JSON, so not a key
      if (!key) return refuse("This isn't a service account key. Upload the JSON file from Google.")
      try {
        await serviceAccountAuth(key).getAccessToken()
      } catch (error) {
        return refuse(
          loginEnded(error) || /DECODER|PEM|asn1/i.test(String(error))
            ? 'Google refused this key. It may be deleted. Make a new one and upload that.'
            : "Google didn't answer. Try again in a few minutes.",
        )
      }
      const id = await saveConnection(
        req.payload,
        {
          kind: 'service_account',
          email: key.client_email,
          secret: JSON.stringify(key),
          scopes: dataScopes.join(' '),
        },
        req.user!,
      )
      return Response.json({ id, ...(await discoverProperties(req.payload, id)) })
    }),
  },
  {
    path: '/:id/refresh-properties',
    method: 'post',
    handler: forAdmins(async (req) =>
      Response.json(await discoverProperties(req.payload, Number(req.routeParams?.id))),
    ),
  },
  {
    path: '/:id/disconnect',
    method: 'post',
    handler: forAdmins(async (req) => {
      await disconnect(req.payload, Number(req.routeParams?.id), req.user!)
      return Response.json({ ok: true })
    }),
  },
]
