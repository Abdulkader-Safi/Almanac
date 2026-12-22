import config from '@payload-config'
import { Clock } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'

import { Page } from '@/components/shell/page'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
import { Time } from '@/components/ui/time'
import { requireAdmin } from '@/lib/admin'
import type { AuditLog } from '@/payload-types'

import { UserFilter } from './filter'

export const metadata: Metadata = { title: 'Audit log' }

const sources = { history: 'History', google: 'Google', mixed: 'Both', none: 'None' }
const outcomes: Record<AuditLog['outcome'], [Tone, string]> = {
  ok: ['success', 'OK'],
  denied: ['warning', 'Denied'],
  error: ['destructive', 'Error'],
}
const size = 15

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function AuditLogPage({ searchParams }: Props) {
  await requireAdmin()
  const query = await searchParams
  const whole = (name: string) => {
    const value = Number(query[name])
    return Number.isInteger(value) && value > 0 && value < 2 ** 31 ? value : null
  }
  const user = whole('user')
  const payload = await getPayload({ config })
  const [log, users, ga4] = await Promise.all([
    payload.find({
      collection: 'audit-log',
      where: user ? { user: { equals: user } } : {},
      sort: ['-at', '-id'],
      limit: size,
      page: whole('page') ?? 1,
      depth: 0,
    }),
    payload.find({ collection: 'users', pagination: false, depth: 0, sort: 'name' }),
    payload.find({ collection: 'ga4-properties', pagination: false, depth: 0 }),
  ])
  const names = new Map(ga4.docs.map((p) => [p.propertyId, p.displayName]))
  /** What the entry is about: its properties, or else the user or account an admin changed. */
  const about = ({ properties, args }: AuditLog) => {
    const list = (properties ?? []) as string[]
    if (list.length > 1) return `${list.length} properties`
    if (list.length) return names.get(list[0]) ?? list[0]
    const { user: who, account } = (args ?? {}) as { user?: unknown; account?: unknown }
    return String(who ?? account ?? '')
  }
  const pageLink = (page: number) =>
    `/admin/audit-log?${new URLSearchParams({ ...(user && { user: String(user) }), page: String(page) })}`
  const start = (log.page! - 1) * size + 1

  return (
    <Page title="Audit log">
      {(log.totalDocs > 0 || user) && (
        <div className="flex">
          <UserFilter
            value={user ? String(user) : 'all'}
            users={users.docs.map(({ id, email }) => ({ value: String(id), label: email }))}
          />
        </div>
      )}
      <Card>
        {log.docs.length > 0 && (
          <Table className="min-w-260">
            <TableHead>
              <Th className="w-39">Time</Th>
              <Th className="w-54">User</Th>
              <Th className="w-32">App</Th>
              <Th className="w-54">Tool or action</Th>
              <Th>Properties</Th>
              <Th className="w-23">Source</Th>
              <Th className="w-28">Outcome</Th>
            </TableHead>
            <tbody>
              {log.docs.map((entry) => {
                const [tone, word] = outcomes[entry.outcome]
                return (
                  <Tr key={entry.id} compact>
                    <Td className="font-mono text-small text-muted-foreground">
                      <Time value={entry.at} />
                    </Td>
                    <Td title={entry.userEmail}>{entry.userEmail}</Td>
                    <Td title={entry.clientName}>{entry.clientName}</Td>
                    <Td className="font-mono text-small">{entry.tool}</Td>
                    <Td title={about(entry)}>{about(entry)}</Td>
                    <Td className="text-muted-foreground">{sources[entry.source]}</Td>
                    <Td>
                      <Badge tone={tone}>{word}</Badge>
                    </Td>
                  </Tr>
                )
              })}
            </tbody>
          </Table>
        )}
        {log.docs.length > 0 && (
          <div className="flex h-11 items-center gap-2 border-t pr-3 pl-4">
            <p className="flex-1 text-muted-foreground">
              {start.toLocaleString('en')} to {(start + log.docs.length - 1).toLocaleString('en')}{' '}
              of {log.totalDocs.toLocaleString('en')}
            </p>
            {[
              { label: 'Previous', page: log.prevPage },
              { label: 'Next', page: log.nextPage },
            ].map(({ label, page }) =>
              page ? (
                <Button key={label} variant="outline" size="sm" asChild>
                  <Link href={pageLink(page)}>{label}</Link>
                </Button>
              ) : (
                <Button key={label} variant="outline" size="sm" disabled>
                  {label}
                </Button>
              ),
            )}
          </div>
        )}
        {!log.docs.length && (
          <EmptyState icon={Clock} title={user ? 'Nothing here' : 'No calls yet'}>
            {user
              ? 'No entry matches.'
              : 'Every question asked in an AI app and every change made here shows up in this list.'}
          </EmptyState>
        )}
      </Card>
    </Page>
  )
}
