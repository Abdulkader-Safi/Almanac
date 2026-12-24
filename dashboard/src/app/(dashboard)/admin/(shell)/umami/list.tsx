'use client'

import { Search } from 'lucide-react'
import { useState } from 'react'

import { Card } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Filter } from '@/components/ui/menu'
import { RowLink } from '@/components/ui/table'

import { PropertySwitch } from '../[source]/actions'
import type { Row } from './data'

const columns: Column[] = [
  { head: 'On', width: 'w-14' },
  { head: 'Property' },
  { head: 'Umami', width: 'w-56', cell: 'text-muted-foreground' },
  { head: 'Users', width: 'w-15', right: true },
  { head: 'Open', width: 'w-10', bare: true },
]
/** Columns about running Almanac. A user doesn't get them. */
const forAdmins = ['On', 'Umami', 'Users']
const all = { value: 'all', label: 'All' }

export function UmamiList({
  properties,
  servers,
  admin,
}: {
  properties: Row[]
  /** Names, for the filter. */
  servers: string[]
  admin: boolean
}) {
  const show = (_: unknown, i: number) => admin || !forAdmins.includes(columns[i].head)
  const [text, setText] = useState('')
  const [server, setServer] = useState('all')
  const shown = properties.filter(
    (p) =>
      `${p.name} ${p.domain}`.toLowerCase().includes(text.trim().toLowerCase()) &&
      (server === 'all' || p.server === server),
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
        {servers.length > 1 && (
          <Filter
            name="Umami"
            value={server}
            onChange={setServer}
            options={[all, ...servers.map((name) => ({ value: name, label: name }))]}
          />
        )}
      </div>
      <Card>
        {shown.length ? (
          <DataTable
            label="Properties"
            className={admin ? 'min-w-160' : undefined}
            row="h-13"
            size={25}
            resetKey={[text, server].join()}
            columns={columns.filter(show)}
            rows={shown.map((p) => ({
              key: p.id,
              cells: [
                {
                  show: (
                    <PropertySwitch source="umami" id={p.id} name={p.name} enabled={p.enabled} />
                  ),
                  sort: Number(p.enabled),
                },
                { show: <TwoLines title={p.name} detail={p.domain} />, sort: p.name },
                p.server,
                p.users,
                { show: <RowLink href={`/admin/umami/${p.id}`} label={p.name} /> },
              ].filter(show),
            }))}
          />
        ) : (
          <EmptyState icon={Search} title="No property matches">
            Try another name{servers.length > 1 && ', or set the filter to All'}.
          </EmptyState>
        )}
      </Card>
    </>
  )
}
