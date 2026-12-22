import config from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { requireAdmin } from '@/lib/admin'
import { publicUrl } from '@/lib/publicUrl'
import { suggestPassword } from '@/lib/suggestPassword'

import { loadProperties } from '../data'
import { CreateUser } from './create'

export const metadata: Metadata = { title: 'Create a user' }

export default async function CreateUserPage() {
  await requireAdmin()
  return (
    <CreateUser
      options={await loadProperties(await getPayload({ config }))}
      suggested={suggestPassword()}
      mcpAddress={publicUrl('/mcp')}
    />
  )
}
