import config from '@payload-config'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { AuthPage } from '@/components/shell/auth-page'
import { LeaveDevice } from '@/components/shell/leave-device'
import { getAdmin } from '@/lib/admin'

import { CreateAdminForm, SignInForm } from './forms'

export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (await getAdmin()) redirect('/admin')
  const payload = await getPayload({ config })
  const { totalDocs } = await payload.count({ collection: 'users' })

  return (
    <AuthPage>
      {'signed-out' in (await searchParams) && <LeaveDevice />}
      {totalDocs === 0 ? <CreateAdminForm /> : <SignInForm />}
    </AuthPage>
  )
}
