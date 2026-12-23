import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { AuthPage } from '@/components/shell/auth-page'
import { linkWorks } from '@/lib/resetPassword'

import { BrokenLink, ResetForm } from './form'

// The address holds the token, so it is never passed on to another site.
export const metadata: Metadata = { title: 'Choose a new password', referrer: 'no-referrer' }

type Props = { searchParams: Promise<{ token?: string | string[] }> }

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token } = await searchParams
  const works = typeof token === 'string' && (await linkWorks(await getPayload({ config }), token))
  return <AuthPage>{works ? <ResetForm token={token} /> : <BrokenLink />}</AuthPage>
}
