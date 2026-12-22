import config from '@payload-config'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { LogoLockup } from '@/components/brand/logo'
import { MoonTable } from '@/components/brand/moon'
import { getAdmin } from '@/lib/admin'

import { CreateAdminForm, SignInForm } from './forms'

export const metadata: Metadata = { title: 'Sign in' }

export default async function SignInPage() {
  if (await getAdmin()) redirect('/admin')
  const payload = await getPayload({ config })
  const { totalDocs } = await payload.count({ collection: 'users' })

  return (
    <div className="flex min-h-dvh flex-col items-center">
      <main className="flex w-full flex-1 flex-col items-center justify-center gap-5 p-6">
        <LogoLockup />
        <div className="flex w-full max-w-100 flex-col gap-4 rounded-xl border bg-card p-6 shadow-card">
          {totalDocs === 0 ? <CreateAdminForm /> : <SignInForm />}
        </div>
      </main>
      <MoonTable date={new Date()} className="mb-5 w-260 max-lg:hidden" />
    </div>
  )
}
