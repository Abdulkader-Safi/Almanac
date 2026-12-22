import config from '@payload-config'
import { getPayload } from 'payload'

import { json, preflight, readBody } from '@/lib/oauth/http'
import { revokeToken } from '@/lib/oauth/tokens'

export const OPTIONS = preflight

export async function POST(req: Request) {
  const form = new URLSearchParams((await readBody(req)) ?? '')
  if (!form.get('token')) return json({ error: 'invalid_request' }, 400)
  await revokeToken(await getPayload({ config }), form)
  return json({})
}
