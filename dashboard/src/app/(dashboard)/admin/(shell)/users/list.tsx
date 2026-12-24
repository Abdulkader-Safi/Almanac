'use client'

import { Search, Users } from 'lucide-react'
import { useState } from 'react'

import { Phase } from '@/components/brand/moon'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Link } from '@/components/ui/link'
import { Filter } from '@/components/ui/menu'
import { RowLink } from '@/components/ui/table'
import { Time } from '@/components/ui/time'
import { accessPhase } from '@/lib/moon'

import { AccountBadge } from './shared'

type Row = {
  id: number
  name: string
  email: string
  role: 'admin' | 'user'
  disabled: boolean
  lastQuestion: string | null
  gsc: number
  ga4: number
  umami: number
}

const columns: Column[] = [
  { head: 'User' },
  { head: 'Role', width: 'w-24' },
  { head: 'Can ask about', width: 'w-56' },
  {
    head: 'Last question',
    width: 'w-41',
    cell: 'font-mono text-small text-muted-foreground',
    first: 'desc',
  },
  { head: 'Status', width: 'w-33' },
  { head: 'Open', width: 'w-13', bare: true },
]

const mayAsk = ({ gsc, ga4, umami }: Row) =>
  `${gsc} GSC, ${ga4} GA4${umami ? `, ${umami} Umami` : ''}`

export function UserList({ users, total }: { users: Row[]; total: number }) {
  const [text, setText] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const alone = users.length === 1
  const shown = users.filter(
    (user) =>
      `${user.name} ${user.email}`.toLowerCase().includes(text.trim().toLowerCase()) &&
      (role === 'all' || user.role === role) &&
      (status === 'all' || (status === 'disabled') === user.disabled),
  )

  return (
    <>
      {!alone && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            label="Find a user"
            hideLabel
            type="search"
            placeholder="Find a user"
            icon={<Search aria-hidden />}
            className="sm:w-70"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Filter
            name="Role"
            value={role}
            onChange={setRole}
            options={[
              { value: 'all', label: 'All' },
              { value: 'admin', label: 'Admin' },
              { value: 'user', label: 'User' },
            ]}
          />
          <Filter
            name="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'disabled', label: 'Disabled' },
            ]}
          />
        </div>
      )}
      <Card>
        {shown.length > 0 && (
          <DataTable
            className="min-w-240"
            row="h-13"
            size={25}
            resetKey={[text, role, status].join()}
            columns={columns}
            rows={shown.map((user) => {
              const admin = user.role === 'admin'
              return {
                key: user.id,
                cells: [
                  {
                    show: (
                      <div className="flex items-center gap-2">
                        <Avatar name={user.name} />
                        <TwoLines title={user.name} detail={user.email} />
                      </div>
                    ),
                    sort: user.name,
                  },
                  admin ? 'Admin' : 'User',
                  {
                    show: (
                      <span className="flex items-center gap-2">
                        <Phase
                          phase={
                            admin ? 'all' : accessPhase(user.gsc + user.ga4 + user.umami, total)
                          }
                        />
                        {admin ? 'Every property that is on' : mayAsk(user)}
                      </span>
                    ),
                    sort: admin ? Infinity : user.gsc + user.ga4 + user.umami,
                  },
                  {
                    show: user.lastQuestion ? <Time value={user.lastQuestion} /> : 'None yet',
                    sort: user.lastQuestion,
                  },
                  {
                    show: <AccountBadge disabled={user.disabled} />,
                    sort: user.disabled ? 'Disabled' : 'Active',
                  },
                  { show: <RowLink href={`/admin/users/${user.id}`} label={user.name} /> },
                ],
              }
            })}
          />
        )}
        {alone && (
          <div className="border-t">
            <EmptyState
              icon={Users}
              title="No users yet"
              action={
                <Button asChild>
                  <Link href="/admin/users/new">Create a user</Link>
                </Button>
              }
            >
              Create one and assign properties.
            </EmptyState>
          </div>
        )}
        {!shown.length && (
          <EmptyState icon={Search} title="No user matches">
            Try another name, or set the filters to All.
          </EmptyState>
        )}
      </Card>
    </>
  )
}
