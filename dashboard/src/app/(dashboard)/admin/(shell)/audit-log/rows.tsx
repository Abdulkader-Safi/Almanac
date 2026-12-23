import { DataTable, type Remote } from '@/components/ui/data-table'
import { RowLink } from '@/components/ui/table'
import { Time } from '@/components/ui/time'
import { propertiesOf } from '@/lib/auditLog'
import type { AuditLog } from '@/payload-types'

import { OutcomeBadge, sources } from './outcome'

/** What the entry is about: its properties, or else the user or account an admin changed. */
function about(entry: AuditLog, nameOf: (key: string) => string) {
  const list = propertiesOf(entry)
  if (list.length > 1) return `${list.length} properties`
  if (list.length) return nameOf(list[0])
  const { user, account } = (entry.args ?? {}) as { user?: unknown; account?: unknown }
  return String(user ?? account ?? '')
}

// `auditSorts` has the same columns in the same order.
const columns = [
  { head: 'Time', width: 'w-39', cell: 'font-mono text-small text-muted-foreground', first: 'desc' as const }, // prettier-ignore
  { head: 'User', width: 'w-51.5' },
  { head: 'App', width: 'w-29' },
  { head: 'Tool or action', width: 'w-51.5', cell: 'font-mono text-small' },
  { head: 'Properties' },
  { head: 'Source', width: 'w-21.5', cell: 'text-muted-foreground' },
  { head: 'Outcome', width: 'w-26.5' },
  { head: 'Open', width: 'w-10', bare: true },
]

/** The audit log's table, also used for the latest calls on the overview. */
export function AuditTable({
  entries,
  nameOf,
  hrefOf,
  size,
  remote,
}: {
  entries: AuditLog[]
  nameOf: (key: string) => string
  hrefOf: (id: number) => string
  size?: number
  remote?: Remote
}) {
  return (
    <DataTable
      className="min-w-260"
      size={size}
      remote={remote}
      columns={columns}
      rows={entries.map((entry) => ({
        key: entry.id,
        cells: [
          { show: <Time value={entry.at} />, sort: entry.at },
          entry.userEmail,
          entry.clientName ?? '',
          entry.tool,
          about(entry, nameOf),
          sources[entry.source],
          { show: <OutcomeBadge outcome={entry.outcome} />, sort: entry.outcome },
          {
            show: (
              <RowLink
                id={`entry-${entry.id}`}
                href={hrefOf(entry.id)}
                scroll={false}
                prefetch={false}
                label={`Open ${entry.tool} by ${entry.userEmail}`}
              />
            ),
          },
        ],
      }))}
    />
  )
}
