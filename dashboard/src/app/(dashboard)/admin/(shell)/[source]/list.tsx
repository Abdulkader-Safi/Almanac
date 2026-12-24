'use client'

import { Search } from 'lucide-react'
import { useState } from 'react'

import { Card } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Filter } from '@/components/ui/menu'
import { SyncStatus } from '@/components/ui/sync-status'
import { RowLink } from '@/components/ui/table'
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

const zone = 'Time zone, currency'
const columns: Column[] = [
  { head: 'On', width: 'w-14' },
  { head: 'Property' },
  { head: zone, width: 'w-44', cell: 'text-muted-foreground' },
  { head: 'History', width: 'w-51.5', cell: 'font-mono text-small' },
  { head: 'Sync', width: 'w-44', first: 'asc' },
  {
    head: 'Last sync',
    width: 'w-36.5',
    cell: 'font-mono text-small text-muted-foreground',
    first: 'desc',
  },
  { head: 'Users', width: 'w-15', right: true },
  { head: 'Open', width: 'w-10', bare: true },
]

function LastSync({ property: { state, lastSyncAt } }: { property: Row }) {
  if (state === 'backfilling') return 'Running now'
  if (lastSyncAt) return <Time value={lastSyncAt} />
  return state === 'off' ? 'Never' : 'Not yet'
}

/** Columns about running Almanac. A user doesn't get them. */
const forAdmins = ['On', 'Sync', 'Users']

export function PropertyList({
  source,
  properties,
  admin,
}: {
  source: 'gsc' | 'ga4'
  properties: Row[]
  admin: boolean
}) {
  const hidden = [...(source === 'ga4' ? [] : [zone]), ...(admin ? [] : forAdmins)]
  const show = (_: unknown, i: number) => !hidden.includes(columns[i].head)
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
        {admin && (
          <>
            <Filter name="Sync" value={sync} onChange={setSync} options={syncs} />
            <Filter
              name="Connection"
              value={connection}
              onChange={setConnection}
              options={[all, ...emails.map((email) => ({ value: email, label: email }))]}
            />
            <Filter name="On" value={on} onChange={setOn} options={switches} />
          </>
        )}
      </div>
      <Card>
        {shown.length ? (
          <DataTable
            className={!admin ? 'min-w-200' : source === 'gsc' ? 'min-w-240' : 'min-w-280'}
            row="h-13"
            size={25}
            resetKey={[text, sync, connection, on].join()}
            columns={columns.filter(show)}
            rows={shown.map((p) => ({
              key: p.id,
              cells: [
                {
                  show: (
                    <PropertySwitch source={source} id={p.id} name={p.name} enabled={p.enabled} />
                  ),
                  sort: Number(p.enabled),
                },
                {
                  show: <TwoLines title={p.name} detail={p.detail} />,
                  sort: p.name.replace(/^(sc-domain:|https?:\/\/)/, ''),
                },
                p.zone ?? '',
                {
                  show: p.history ?? (p.enabled ? 'None yet' : 'None'),
                  sort: p.history,
                  title: p.history ?? undefined,
                },
                {
                  show:
                    p.state === 'backfilling' ? (
                      <SyncStatus status="backfilling" percent={p.percent} />
                    ) : (
                      <SyncStatus status={p.state} />
                    ),
                  sort: syncs.findIndex(({ value }) => value === p.state),
                },
                { show: <LastSync property={p} />, sort: p.lastSyncAt },
                p.users,
                { show: <RowLink href={`/admin/${source}/${p.id}`} label={p.name} /> },
              ].filter(show),
            }))}
          />
        ) : (
          <EmptyState icon={Search} title="No property matches">
            {admin ? 'Try another name, or set the filters to All.' : 'Try another name.'}
          </EmptyState>
        )}
      </Card>
    </>
  )
}
