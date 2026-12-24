'use client'

import { Activity, ChartColumn, Search } from 'lucide-react'
import type { ReactNode } from 'react'

import { Input, Select } from '@/components/ui/input'

import type { Kind } from './data'

export const icons = {
  gscProperties: Search,
  ga4Properties: Activity,
  umamiProperties: ChartColumn,
} satisfies Record<Kind, unknown>

export const none: Record<Kind, number[]> = {
  gscProperties: [],
  ga4Properties: [],
  umamiProperties: [],
}

export const toggled = (list: number[], id: number) =>
  list.includes(id) ? list.filter((other) => other !== id) : [...list, id]

export type Account = { name: string; email: string; role: 'admin' | 'user' }

/** The form is called "account", so the button in the page header can send it. */
export function AccountFields({
  value,
  onChange,
  errors,
  onSubmit,
  roleHint,
  children,
}: {
  value: Account
  onChange: (value: Account) => void
  errors?: Record<string, string>
  onSubmit: () => void
  roleHint?: string
  /** Goes between the email and the role. */
  children?: ReactNode
}) {
  return (
    <form
      id="account"
      className="flex flex-col gap-3.5 px-4 pt-1 pb-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <Input
        label="Name"
        required
        autoComplete="off"
        value={value.name}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
        error={errors?.name}
      />
      <Input
        label="Email"
        type="email"
        required
        autoComplete="off"
        value={value.email}
        onChange={(event) => onChange({ ...value, email: event.target.value })}
        error={errors?.email}
      />
      {children}
      <Select
        label="Role"
        hint={roleHint}
        value={value.role}
        onChange={(event) => onChange({ ...value, role: event.target.value as Account['role'] })}
        error={errors?.role}
      >
        <option value="user">User</option>
        <option value="admin">Admin</option>
      </Select>
    </form>
  )
}
