import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'

import { canSee } from '@/access/canSee'
import { isAdmin } from '@/access/isAdmin'
import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/link'
import { requireUser } from '@/lib/admin'

import { loadWebsite } from './data'
import { WebsiteView } from './view'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** Once per request: the title of the page asks for it too. */
const find = cache(async (id: string) => {
  const user = await requireUser()
  if (!/^\d{1,9}$/.test(id)) notFound()
  const admin = isAdmin({ req: { user } })
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'umami-properties',
    // Someone else's property is as missing as one that never existed.
    where: { and: [{ id: { equals: Number(id) } }, admin ? {} : canSee(user, 'umami')] },
    limit: 1,
    depth: 0,
  })
  return { payload, admin, website: docs[0] ?? notFound() }
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find((await params).id)).website.name }
}

export default async function WebsitePage({ params, searchParams }: Props) {
  const { payload, admin, website } = await find((await params).id)
  const { days } = await searchParams
  const read = await loadWebsite(payload, website, typeof days === 'string' ? days : undefined)
    .then((data) => ({ data }))
    .catch((error) => {
      if (error instanceof Error && error.name === 'UmamiError') return { problem: error.message }
      throw error
    })
  const online = 'data' in read ? read.data.online : 0
  return (
    <Page
      title={website.name}
      parent={{ href: '/admin/umami', label: 'Umami' }}
      badge={online > 0 && <Badge tone="success">{online} online now</Badge>}
    >
      {'data' in read ? (
        <WebsiteView data={read.data} path={`/admin/umami/${website.id}`} />
      ) : (
        <Alert
          tone="destructive"
          title="The numbers can't be read right now"
          action={
            admin && (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/connections">Connect accounts</Link>
              </Button>
            )
          }
        >
          {read.problem} {!admin && 'Try again later, and tell your admin if it goes on.'}
        </Alert>
      )}
    </Page>
  )
}
