import { RowLink, Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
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

/** The audit log's table, also used for the latest calls on the overview. */
export function AuditTable({
  entries,
  nameOf,
  hrefOf,
}: {
  entries: AuditLog[]
  nameOf: (key: string) => string
  hrefOf: (id: number) => string
}) {
  return (
    <Table className="min-w-260">
      <TableHead>
        <Th className="w-39">Time</Th>
        <Th className="w-51.5">User</Th>
        <Th className="w-29">App</Th>
        <Th className="w-51.5">Tool or action</Th>
        <Th>Properties</Th>
        <Th className="w-21.5">Source</Th>
        <Th className="w-26.5">Outcome</Th>
        <Th className="w-10">
          <span className="sr-only">Open</span>
        </Th>
      </TableHead>
      <tbody>
        {entries.map((entry) => (
          <Tr key={entry.id} compact>
            <Td className="font-mono text-small text-muted-foreground">
              <Time value={entry.at} />
            </Td>
            <Td title={entry.userEmail}>{entry.userEmail}</Td>
            <Td title={entry.clientName}>{entry.clientName}</Td>
            <Td className="font-mono text-small">{entry.tool}</Td>
            <Td title={about(entry, nameOf)}>{about(entry, nameOf)}</Td>
            <Td className="text-muted-foreground">{sources[entry.source]}</Td>
            <Td>
              <OutcomeBadge outcome={entry.outcome} />
            </Td>
            <Td>
              <RowLink
                id={`entry-${entry.id}`}
                href={hrefOf(entry.id)}
                scroll={false}
                prefetch={false}
                label={`Open ${entry.tool} by ${entry.userEmail}`}
              />
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  )
}
