'use client'

import { Search, Users } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Phase } from '@/components/brand/moon'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Filter } from '@/components/ui/menu'
import { RowLink, Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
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
}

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
          <Table className="min-w-240">
            <TableHead>
              <Th>User</Th>
              <Th className="w-24">Role</Th>
              <Th className="w-56">Can ask about</Th>
              <Th className="w-41">Last question</Th>
              <Th className="w-33">Status</Th>
              <Th className="w-13">
                <span className="sr-only">Open</span>
              </Th>
            </TableHead>
            <tbody>
              {shown.map((user) => (
                <Tr key={user.id}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <Avatar name={user.name} />
                      <TwoLines title={user.name} detail={user.email} />
                    </div>
                  </Td>
                  <Td>{user.role === 'admin' ? 'Admin' : 'User'}</Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <Phase
                        phase={
                          user.role === 'admin' ? 'all' : accessPhase(user.gsc + user.ga4, total)
                        }
                      />
                      {user.role === 'admin'
                        ? 'Every property that is on'
                        : `${user.gsc} GSC, ${user.ga4} GA4`}
                    </span>
                  </Td>
                  <Td className="font-mono text-small text-muted-foreground">
                    {user.lastQuestion ? <Time value={user.lastQuestion} /> : 'None yet'}
                  </Td>
                  <Td>
                    <AccountBadge disabled={user.disabled} />
                  </Td>
                  <Td>
                    <RowLink href={`/admin/users/${user.id}`} label={user.name} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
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
