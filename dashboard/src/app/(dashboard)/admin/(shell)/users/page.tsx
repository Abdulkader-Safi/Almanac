import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { Page } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/link'
import { requireAdmin } from '@/lib/admin'
import { lastQuestions } from '@/lib/audit'

import { idsOf, loadProperties, type Kind } from './data'
import { UserList } from './list'

export const metadata: Metadata = { title: 'Users' }

export default async function UsersPage() {
  const admin = await requireAdmin()
  const payload = await getPayload({ config })
  const [users, options, asked] = await Promise.all([
    payload.find({ collection: 'users', pagination: false, depth: 0, sort: 'name' }),
    loadProperties(payload),
    lastQuestions(payload),
  ])
  const on = (kind: Kind) => new Set(options[kind].filter((p) => p.on).map((p) => p.id))
  const [gsc, ga4, umami] = [on('gscProperties'), on('ga4Properties'), on('umamiProperties')]

  return (
    <Page
      title="Users"
      aside={
        <Button asChild>
          <Link href="/admin/users/new">Create a user</Link>
        </Button>
      }
    >
      <UserList
        total={gsc.size + ga4.size + umami.size}
        users={users.docs
          .map((user) => ({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            disabled: Boolean(user.disabled),
            lastQuestion: asked.get(user.id) ?? null,
            gsc: idsOf(user, 'gscProperties').filter((id) => gsc.has(id)).length,
            ga4: idsOf(user, 'ga4Properties').filter((id) => ga4.has(id)).length,
            umami: idsOf(user, 'umamiProperties').filter((id) => umami.has(id)).length,
          }))
          .sort((a, b) => Number(b.id === admin.id) - Number(a.id === admin.id))}
      />
    </Page>
  )
}
