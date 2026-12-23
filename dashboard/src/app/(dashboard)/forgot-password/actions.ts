'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { after } from 'next/server'
import { getPayload } from 'payload'

import { allow, ipOf, PER_IP } from '@/lib/attempts'
import { emailResetLink } from '@/lib/resetPassword'

export type State = { sent?: boolean; locked?: boolean; email?: string }

export async function askForLink(_: State, form: FormData): Promise<State> {
  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 254)
  const ip = ipOf(await headers())
  if ((ip && !allow(`reset-ip:${ip}`, PER_IP)) || !allow(`reset:${email}`, 3)) {
    return { locked: true, email }
  }
  // After the answer, so its time doesn't tell whether the account exists.
  after(async () => {
    const payload = await getPayload({ config })
    await emailResetLink(payload, email).catch((err) =>
      payload.logger.error({ err }, 'Could not make a password link'),
    )
  })
  return { sent: true, email }
}
