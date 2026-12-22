'use client'

import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent } from '@/components/ui/drawer'
import { Filter } from '@/components/ui/menu'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/toast'

type Option = { value: string; label: string }

const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
]

/** The choices live in the address, so "See their calls" can link to one. `query` is that address. */
export function Filters({
  query,
  users,
  properties,
  tools,
}: {
  query: string
  users: Option[]
  properties: Option[]
  tools: string[]
}) {
  const router = useRouter()
  const chosen = new URLSearchParams(query)
  const set = (name: string, value: string | null) => {
    const next = new URLSearchParams(query)
    if (value === null) next.delete(name)
    else next.set(name, value)
    router.push(`/admin/audit-log?${next}`)
  }
  const filter = (label: string, name: string, options: Option[]) => (
    <Filter
      name={label}
      value={chosen.get(name) ?? 'all'}
      options={[{ value: 'all', label: 'All' }, ...options]}
      onChange={(value) => set(name, value === 'all' ? null : value)}
    />
  )
  return (
    <div className="flex flex-wrap items-center gap-2">
      {filter('User', 'user', users)}
      {filter('Property', 'property', properties)}
      {filter(
        'Tool',
        'tool',
        tools.map((tool) => ({ value: tool, label: tool })),
      )}
      <Filter
        name="Dates"
        value={chosen.get('days') ?? '30'}
        options={periods}
        onChange={(value) => set('days', value === '30' ? null : value)}
      />
      <label className="flex h-8 cursor-pointer items-center gap-2 px-2">
        <Switch
          checked={chosen.has('errors')}
          onCheckedChange={(on) => set('errors', on ? '1' : null)}
        />
        Errors and denied only
      </label>
      {query && (
        <Button variant="ghost" className="ml-auto" onClick={() => router.push('/admin/audit-log')}>
          Clear filters
        </Button>
      )}
    </div>
  )
}

export function ExportButton({ query, disabled }: { query: string; disabled: boolean }) {
  const toast = useToast()
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready')
  // ponytail: the browser holds the whole file for a moment, so that the message can say when it is
  // done and when it failed. Make it a plain link if a log ever gets too big for that.
  const download = async () => {
    setState('busy')
    try {
      const res = await fetch(`/api/audit-log/export.csv?${query}`)
      if (!res.ok) throw new Error(`Status ${res.status}`)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(await res.blob())
      link.download = `almanac-audit-${new Date().toLocaleDateString('sv-SE')}.csv`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      setState('ready')
      toast(`${link.download} downloaded`)
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      {state === 'failed' && (
        <p role="alert" className="text-destructive">
          The export failed. Try again.
        </p>
      )}
      <Button variant="outline" disabled={disabled || state === 'busy'} onClick={download}>
        Export CSV
      </Button>
    </>
  )
}

/** Open while the address names an entry. */
export function EntryDrawer({
  id,
  title,
  time,
  badge,
  closeHref,
  children,
}: {
  id: number
  title: string
  time: ReactNode
  badge: ReactNode
  closeHref: string
  children: ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true) // closes at once, before the page answers
  const close = () => {
    setOpen(false)
    router.push(closeHref, { scroll: false })
  }
  return (
    <Drawer open={open} onOpenChange={close}>
      <DrawerContent
        title={title}
        description={time}
        badge={badge}
        className="w-120"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(`entry-${id}`)?.focus()
        }}
      >
        {children}
      </DrawerContent>
    </Drawer>
  )
}
