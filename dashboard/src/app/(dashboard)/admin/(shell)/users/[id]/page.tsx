import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { requireAdmin } from '@/lib/admin'
import { lastQuestions } from '@/lib/audit'
import { appsOf } from '@/lib/oauth/tokens'

import { idsOf, loadProperties } from '../data'
import { EditUser } from './edit'

export const metadata: Metadata = { title: 'User' }

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin()
  const { id } = await params
  const payload = await getPayload({ config })
  const [{ docs: users }, options] = await Promise.all([
    payload.find({ collection: 'users', pagination: false, depth: 0, sort: 'createdAt' }),
    loadProperties(payload),
  ])
  const user = users.find((u) => String(u.id) === id)
  if (!user) notFound()
  const [apps, asked] = await Promise.all([
    appsOf(payload, user.id),
    lastQuestions(payload, user.id),
  ])

  return (
    <EditUser
      key={user.id}
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        disabled: Boolean(user.disabled),
        disabledAt: user.disabledAt ?? null,
        createdAt: user.createdAt,
        createdBy: users.find((u) => u.id === user.createdBy)?.name ?? null,
        first: user === users[0],
        apps,
        lastQuestion: asked.get(user.id) ?? null,
        gscProperties: idsOf(user, 'gscProperties'),
        ga4Properties: idsOf(user, 'ga4Properties'),
        umamiProperties: idsOf(user, 'umamiProperties'),
      }}
      options={options}
      self={user.id === admin.id}
      // Only an admin who can sign in sees this page, so with one left it is the one looking.
      onlyAdmin={
        user.id === admin.id && users.filter((u) => u.role === 'admin' && !u.disabled).length === 1
      }
    />
  )
}
