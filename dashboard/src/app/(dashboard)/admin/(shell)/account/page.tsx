import config from '@payload-config'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { isAdmin } from '@/access/isAdmin'
import { Page } from '@/components/shell/page'
import { Card, CardHeader } from '@/components/ui/card'
import { DetailRow } from '@/components/ui/card-rows'
import { requireUser } from '@/lib/admin'
import { appsOf } from '@/lib/oauth/tokens'

import { PasswordForm } from './form'

export const metadata: Metadata = { title: 'Your account' }

export default async function AccountPage() {
  const user = await requireUser()
  if (isAdmin({ req: { user } })) redirect(`/admin/users/${user.id}`)
  const apps = await appsOf(await getPayload({ config }), user.id)
  return (
    <Page title="Your account">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-[min(100%,--spacing(100))] flex-1">
          <Card>
            <CardHeader title="Change your password" />
            <PasswordForm email={user.email} />
          </Card>
        </div>
        <div className="w-full shrink-0 md:w-90">
          <Card>
            <CardHeader title="Details" detail="Your admin can change these" />
            <dl>
              <DetailRow label="Name">{user.name}</DetailRow>
              <DetailRow label="Email">{user.email}</DetailRow>
              <DetailRow label="Signed in with">{apps.join(', ') || 'No AI app'}</DetailRow>
            </dl>
          </Card>
        </div>
      </div>
    </Page>
  )
}
