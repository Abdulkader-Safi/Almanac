import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { Time } from '@/components/ui/time'

import { NewKey, ServerMenu } from '../umami/actions'
import type { Connection } from '../umami/data'

export const ServerBadge = ({ server }: { server: Connection }) =>
  server.lastError ? (
    <Badge tone="destructive">Needs attention</Badge>
  ) : (
    <Badge tone="success">Connected</Badge>
  )

/** Umami servers that stopped answering, and the way to fix it. */
export const BrokenServers = ({ servers }: { servers: Connection[] }) =>
  servers.map(
    (one) =>
      one.lastError && (
        <Alert
          key={one.id}
          tone="destructive"
          title={`${one.name} needs attention`}
          action={<NewKey server={one} />}
        >
          {one.lastError} Its numbers can&apos;t be read until this works again.
        </Alert>
      ),
  )

const columns: Column[] = [
  { head: 'Server' },
  { head: 'Properties', width: 'w-34' },
  {
    head: 'Last checked',
    width: 'w-41.5',
    cell: 'font-mono text-small text-muted-foreground',
    first: 'desc',
  },
  { head: 'Status', width: 'w-41.5' },
  { head: 'Actions', width: 'w-13', bare: true },
]

export const Servers = ({ servers }: { servers: (Connection & { properties: number })[] }) => (
  <Card>
    <CardHeader title="Umami" detail="Your own servers" />
    <DataTable
      label="Umami"
      className="min-w-190"
      row="h-14"
      size={25}
      columns={columns}
      rows={servers.map((one) => ({
        key: one.id,
        cells: [
          {
            show: <TwoLines title={one.name} detail={one.url.replace(/^https?:\/\//, '')} />,
            sort: one.name,
          },
          one.properties,
          {
            show: one.lastCheckedAt && <Time value={one.lastCheckedAt} />,
            sort: one.lastCheckedAt,
          },
          { show: <ServerBadge server={one} />, sort: one.lastError ? 0 : 1 },
          { show: <ServerMenu server={one} /> },
        ],
      }))}
    />
  </Card>
)
