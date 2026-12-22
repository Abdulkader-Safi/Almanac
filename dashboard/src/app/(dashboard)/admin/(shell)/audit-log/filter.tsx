'use client'

import { useRouter } from 'next/navigation'

import { Filter } from '@/components/ui/menu'

type Option = { value: string; label: string }

/** The choice lives in the address, so "See their calls" can link to it. */
export function UserFilter({ value, users }: { value: string; users: Option[] }) {
  const router = useRouter()
  return (
    <Filter
      name="User"
      value={value}
      options={[{ value: 'all', label: 'All' }, ...users]}
      onChange={(id) => router.push(`/admin/audit-log${id === 'all' ? '' : `?user=${id}`}`)}
    />
  )
}
