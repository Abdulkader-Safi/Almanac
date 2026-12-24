'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { ipOf } from '@/lib/attempts'
import { checkRequest, grant } from '@/lib/oauth/authorize'
import { passwordLogin, type Problem } from '@/lib/passwordLogin'

export type State = { problem?: Problem | 'broken'; email?: string }

export async function signIn(_: State, form: FormData): Promise<State> {
  const payload = await getPayload({ config })
  // The form carries the request back, so it is checked again as if it were new.
  const query = new URLSearchParams(String(form.get('request') ?? ''))
  const request = await checkRequest(payload, query, ipOf(await headers()))
  if (!request) return { problem: 'broken' }

  const result = await passwordLogin(payload, form, { app: request.client.clientName })
  if ('problem' in result) return result
  redirect(await grant(payload, request, result.user.id))
}
