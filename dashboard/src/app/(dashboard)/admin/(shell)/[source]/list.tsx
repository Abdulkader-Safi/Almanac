'use client'

import { Search } from 'lucide-react'
import { useState } from 'react'

import { Card } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Filter } from '@/components/ui/menu'
import { SyncStatus } from '@/components/ui/sync-status'
import { RowLink, Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
import { Time } from '@/components/ui/time'

import { PropertySwitch } from './actions'
import type { Row } from './data'

const all = { value: 'all', label: 'All' }
const syncs = [
  all,
  { value: 'synced', label: 'Synced' },
  { value: 'backfilling', label: 'Backfilling' },
  { value: 'queued', label: 'Queued' },
  { value: 'paused', label: 'Paused, quota' },
  { value: 'failed', label: 'Failed' },
  { value: 'off', label: 'Off' },
]
const switches = [all, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]

function LastSync({ property: { state, lastSyncAt } }: { property: Row }) {
  if (state === 'backfilling') return 'Running now'
  if (lastSyncAt) return <Time value={lastSyncAt} />
  return state === 'off' ? 'Never' : 'Not yet'
}

export function PropertyList({ source, properties }: { source: 'gsc' | 'ga4'; properties: Row[] }) {
  const [text, setText] = useState('')
  const [sync, setSync] = useState('all')
  const [connection, setConnection] = useState('all')
  const [on, setOn] = useState('all')
  const emails = [...new Set(properties.flatMap((p) => p.connections))].sort()
  const shown = properties.filter(
    (p) =>
      `${p.name} ${p.detail}`.toLowerCase().includes(text.trim().toLowerCase()) &&
      (sync === 'all' || p.state === sync) &&
      (connection === 'all' || p.connections.includes(connection)) &&
      (on === 'all' || (on === 'on') === p.enabled),
  )

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          label="Find a property"
          hideLabel
          type="search"
          placeholder="Find a property"
          icon={<Search aria-hidden />}
          className="sm:w-70"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Filter name="Sync" value={sync} onChange={setSync} options={syncs} />
        <Filter
          name="Connection"
          value={connection}
          onChange={setConnection}
          options={[all, ...emails.map((email) => ({ value: email, label: email }))]}
        />
        <Filter name="On" value={on} onChange={setOn} options={switches} />
      </div>
      <Card>
        {shown.length ? (
          <Table className={source === 'gsc' ? 'min-w-240' : 'min-w-280'}>
            <TableHead>
              <Th className="w-14">On</Th>
              <Th>Property</Th>
              {source === 'ga4' && <Th className="w-44">Time zone, currency</Th>}
              <Th className="w-51.5">History</Th>
              <Th className="w-44">Sync</Th>
              <Th className="w-36.5">Last sync</Th>
              <Th className="w-15 text-right">Users</Th>
              <Th className="w-10">
                <span className="sr-only">Open</span>
              </Th>
            </TableHead>
            <tbody>
              {shown.map((p) => (
                <Tr key={p.id}>
                  <Td>
                    <PropertySwitch source={source} id={p.id} name={p.name} enabled={p.enabled} />
                  </Td>
                  <Td>
                    <TwoLines title={p.name} detail={p.detail} />
                  </Td>
                  {source === 'ga4' && (
                    <Td className="text-muted-foreground" title={p.zone ?? undefined}>
                      {p.zone}
                    </Td>
                  )}
                  <Td className="font-mono text-small">
                    {p.history ?? (p.enabled ? 'None yet' : 'None')}
                  </Td>
                  <Td>
                    {p.state === 'backfilling' ? (
                      <SyncStatus status="backfilling" percent={p.percent} />
                    ) : (
                      <SyncStatus status={p.state} />
                    )}
                  </Td>
                  <Td className="font-mono text-small text-muted-foreground">
                    <LastSync property={p} />
                  </Td>
                  <Td className="text-right">{p.users}</Td>
                  <Td>
                    <RowLink href={`/admin/${source}/${p.id}`} label={p.name} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState icon={Search} title="No property matches">
            Try another name, or set the filters to All.
          </EmptyState>
        )}
      </Card>
    </>
  )
}
