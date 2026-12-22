import config from '@payload-config'
import { getPayload } from 'payload'

import { json, preflight, readBody } from '@/lib/oauth/http'
import { answerToken } from '@/lib/oauth/tokens'

export const OPTIONS = preflight

export async function POST(req: Request) {
  const form = new URLSearchParams((await readBody(req)) ?? '')
  const answer = await answerToken(await getPayload({ config }), form)
  return json(answer, 'error' in answer ? 400 : 200)
}
