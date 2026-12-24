'use client'

import { RefreshCw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useOptimistic, useState, useTransition } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { daysBetween } from '@/lib/dates'

import { plural } from '../connections/words'

type Source = 'gsc' | 'ga4'

/** Loads the page's numbers again every 5 seconds. Show it while a sync is waiting or running. */
export function Polling() {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh()
    }, 5_000)
    return () => clearInterval(timer)
  }, [router])
  return null
}

export function PropertySwitch({
  source,
  id,
  name,
  enabled,
}: {
  source: Source | 'umami'
  id: number
  name: string
  enabled: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [on, turn] = useOptimistic(enabled)
  const [, start] = useTransition()
  return (
    <Switch
      aria-label={source === 'umami' ? name : `Sync ${name}`}
      className="relative z-10"
      checked={on}
      onCheckedChange={(next) =>
        start(async () => {
          turn(next)
          const path = `${source}-properties/${id}?depth=0`
          const { error } = await api('PATCH', path, JSON.stringify({ enabled: next }))
          if (error) toast(error)
          router.refresh()
        })
      }
    />
  )
}

export function RetryButton({ source, id }: { source: Source; id: number }) {
  const router = useRouter()
  const toast = useToast()
  const [pending, start] = useTransition()
  const retry = () =>
    start(async () => {
      const { error } = await api('POST', `properties/${source}/${id}/retry`)
      toast(error ?? 'Sync started')
      router.refresh()
    })
  return (
    <Button variant="outline" onClick={retry} disabled={pending}>
      <RefreshCw aria-hidden />
      Try again
    </Button>
  )
}

type Dates = { from: string; to: string }

export function ResyncButton({
  source,
  id,
  name,
  limits,
  initial,
}: {
  source: Source
  id: number
  name: string
  /** The first and last day Google can still answer for. */
  limits: Dates
  initial: Dates
}) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [{ from, to }, setDates] = useState(initial)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  // Dates compare as text, and an empty field is ''.
  const valid = from >= limits.from && to <= limits.to && from <= to
  const problem =
    from && to && !valid
      ? `Pick days from ${limits.from} to ${limits.to}, the first one first.`
      : ''

  const resync = () =>
    start(async () => {
      const body = JSON.stringify({ start: from, end: to })
      const answer = await api('POST', `properties/${source}/${id}/resync`, body)
      if (answer.error) return setError(answer.error)
      setOpen(false)
      toast('Re-sync started')
      router.refresh()
    })
  const field = (label: string, value: string, change: (value: string) => Dates) => (
    <Input
      label={label}
      type="date"
      required
      min={limits.from}
      max={limits.to}
      value={value}
      error={Boolean(problem)}
      onChange={(event) => setDates(change(event.target.value))}
    />
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setDates(initial)
        setError(undefined)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <RefreshCw aria-hidden />
          Re-sync dates
        </Button>
      </DialogTrigger>
      <DialogContent
        title={`Re-sync ${name}`}
        description="Almanac asks Google for these days again and replaces what is saved."
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={resync} disabled={!valid || pending}>
              Re-sync {valid && plural(daysBetween(from, to) + 1, 'day', 'days')}
            </Button>
          </>
        }
      >
        <div className="flex gap-3">
          {field('From', from, (value) => ({ from: value, to }))}
          {field('To', to, (value) => ({ from, to: value }))}
        </div>
        {source === 'gsc' && (
          <Alert title="Google keeps 16 months">
            The earliest day you can pick is {limits.from}. Older history stays as it is.
          </Alert>
        )}
        {(problem || error) && <Alert tone="destructive" role="alert" title={problem || error} />}
      </DialogContent>
    </Dialog>
  )
}
