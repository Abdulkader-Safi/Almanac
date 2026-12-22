import config from '@payload-config'
import { Clock, Search } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'

import { Page } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { requireAdmin } from '@/lib/admin'
import { actions, auditFilters, auditPage } from '@/lib/auditLog'
import { propertyKey } from '@/lib/propertyKey'
import { tools } from '@/mcp/server'

import { Entry } from './entry'
import { ExportButton, Filters } from './filter'
import { AuditTable } from './rows'

export const metadata: Metadata = { title: 'Audit log' }

const size = 15
const toolNames = [...tools.map(({ name }) => name), ...actions]
const everything = auditFilters(new URLSearchParams({ days: 'all' }))

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function AuditLogPage({ searchParams }: Props) {
  await requireAdmin()
  const given = await searchParams
  const whole = (name: string) => {
    const value = Number(given[name])
    return Number.isInteger(value) && value > 0 && value < 2 ** 31 ? value : null
  }
  // Only the filters, so a link or an export never carries a page or an open entry along.
  const query = new URLSearchParams()
  for (const name of ['user', 'property', 'tool', 'days', 'errors']) {
    const value = given[name]
    if (typeof value === 'string' && value) query.set(name, value)
  }
  const filters = auditFilters(query)
  const filtered = query.size > 0
  const page = whole('page') ?? 1
  const open = whole('entry')

  const payload = await getPayload({ config })
  const all = { pagination: false, depth: 0 } as const
  const [log, { total: ever }, users, gsc, ga4, opened] = await Promise.all([
    auditPage(payload, filters, page, size),
    auditPage(payload, everything, 1, 0),
    payload.find({ collection: 'users', ...all, sort: 'name' }),
    payload.find({ collection: 'gsc-properties', ...all, sort: 'siteUrl' }),
    payload.find({ collection: 'ga4-properties', ...all, sort: 'displayName' }),
    open && payload.findByID({ collection: 'audit-log', id: open, depth: 0, disableErrors: true }),
  ])
  const names = new Map(ga4.docs.map((p) => [p.propertyId, p.displayName]))
  const nameOf = (key: string) => names.get(key) ?? key
  const link = (more: Record<string, number>) => {
    const next = new URLSearchParams(query)
    for (const [name, value] of Object.entries(more)) next.set(name, String(value))
    return `/admin/audit-log?${next}`
  }
  const here = page > 1 ? { page } : ({} as Record<string, number>)
  const start = (page - 1) * size
  const shown = `${(start + 1).toLocaleString('en')} to ${(start + log.docs.length).toLocaleString('en')} of ${log.total.toLocaleString('en')}`
  const who = users.docs.find(({ id }) => id === filters.user)?.name.split(' ')[0]
  const onlyErrors = who && filters.errors && !filters.property && !filters.tool
  const period = filters.days ? ` in the last ${filters.days} days` : ''

  return (
    <Page
      title="Audit log"
      aside={ever > 0 && <ExportButton query={query.toString()} disabled={!log.total} />}
    >
      {ever > 0 && (
        <Filters
          query={query.toString()}
          users={users.docs.map(({ id, email }) => ({ value: String(id), label: email }))}
          properties={[
            ...gsc.docs.map((p) => ({ value: propertyKey(p), label: p.siteUrl })),
            ...ga4.docs.map((p) => ({ value: propertyKey(p), label: `${p.displayName} (GA4)` })),
          ]}
          tools={toolNames}
        />
      )}
      <Card>
        {ever > 0 && (
          <AuditTable
            entries={log.docs}
            nameOf={nameOf}
            hrefOf={(id) => link({ ...here, entry: id })}
          />
        )}
        {log.docs.length > 0 && (
          <div className="flex h-11 items-center gap-2 border-t bg-muted pr-3 pl-4">
            <p className="flex-1 text-muted-foreground">
              {filtered && log.total <= size
                ? `${log.total} of ${ever.toLocaleString('en')}`
                : shown}
            </p>
            {[
              { label: 'Previous', to: page - 1, on: page > 1 },
              { label: 'Next', to: page + 1, on: page * size < log.total },
            ].map(({ label, to, on }) =>
              on ? (
                <Button key={label} variant="outline" size="sm" asChild>
                  <Link href={link({ page: to })}>{label}</Link>
                </Button>
              ) : (
                <Button key={label} variant="outline" size="sm" disabled>
                  {label}
                </Button>
              ),
            )}
          </div>
        )}
        {!ever && (
          <EmptyState icon={Clock} title="No calls yet">
            Every question asked in an AI app and every change made here shows up in this list.
          </EmptyState>
        )}
        {ever > 0 && !log.docs.length && (
          <EmptyState
            icon={Search}
            title="Nothing matches"
            action={
              filtered && (
                <Button asChild>
                  <Link href="/admin/audit-log">Clear filters</Link>
                </Button>
              )
            }
          >
            {onlyErrors ? `${who} had no errors${period}.` : `No entry fits${period}.`}
          </EmptyState>
        )}
      </Card>
      {opened && (
        <Entry
          payload={payload}
          entry={opened}
          users={users.docs}
          nameOf={nameOf}
          closeHref={link(here)}
        />
      )}
    </Page>
  )
}
