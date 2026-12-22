'use client'

import { ArrowRight, Ellipsis, RefreshCw, Unplug } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useOptimistic, useState, useTransition, type ComponentProps } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button, IconButton } from '@/components/ui/button'
import { CardHeader } from '@/components/ui/card'
import { TwoLines } from '@/components/ui/card-rows'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Switch } from '@/components/ui/switch'
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast'
import { Upload } from '@/components/ui/upload'

import type { ConnectionView, PropertyView } from './data'
import { plural } from './words'

/** Calls our API. Resolves to its answer, or to `error` in words. Never throws. */
async function api<T>(
  method: string,
  path: string,
  body?: string,
): Promise<Partial<T> & { error?: string }> {
  const error = "That didn't work. Try again."
  try {
    const res = await fetch(`/api/${path}`, {
      method,
      body,
      headers: { 'content-type': 'application/json' },
    })
    const answer = await res.json()
    return res.ok ? answer : { error: typeof answer.error === 'string' ? answer.error : error }
  } catch {
    return { error } as Partial<T> & { error: string }
  }
}

/** Says how the Google sign-in went, once, and takes it out of the address. */
export function ConnectedToast({ found }: { found: number }) {
  const toast = useToast()
  useEffect(() => {
    toast(`Connected. ${plural(found)} found.`)
    window.history.replaceState(null, '', window.location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, [])
  return null
}

function useRefresh(id: number) {
  const router = useRouter()
  const toast = useToast()
  const [pending, start] = useTransition()
  const refresh = () =>
    start(async () => {
      const path = `google-connections/${id}/refresh-properties`
      const {
        error,
        errors,
        added = [],
      } = await api<{ errors: string[]; added: string[] }>('POST', path)
      if (error) toast(error)
      else if (!errors?.length) {
        toast(
          added.length
            ? `${plural(added.length, 'new property', 'new properties')} found`
            : 'No new properties',
        )
      }
      // Problems with Google are saved on the connection, and its page shows them.
      const query = added.length ? `?new=${added.join(',')}` : ''
      router.push(`/admin/connections/${id}${query}`)
      router.refresh()
    })
  return { pending, refresh }
}

export function RefreshButton({ id }: { id: number }) {
  const { pending, refresh } = useRefresh(id)
  return (
    <Button variant="outline" onClick={refresh} disabled={pending}>
      <RefreshCw aria-hidden className={pending ? 'motion-safe:animate-spin' : undefined} />
      Refresh properties
    </Button>
  )
}

type Disconnecting = Pick<ConnectionView, 'id' | 'email' | 'impact'>

function DisconnectDialog({
  connection: { id, email, impact },
  onDone,
}: {
  connection: Disconnecting
  onDone: () => void
}) {
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const { stop, move, to } = impact
  const names = move.length > 2 ? 'They' : move.join(' and ')
  const disconnect = () =>
    start(async () => {
      const answer = await api('POST', `google-connections/${id}/disconnect`)
      if (answer.error) return setError(answer.error)
      onDone()
      router.push(`/admin/connections/${id}`)
      router.refresh()
    })
  return (
    <DialogContent
      title={`Disconnect ${email}?`}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">Keep it</Button>
          </DialogClose>
          <Button variant="destructive" onClick={disconnect} disabled={pending}>
            Disconnect
          </Button>
        </>
      }
    >
      <p>Almanac deletes the saved Google key and stops calling Google through this account.</p>
      {stop > 0 && (
        <Alert tone="warning" title={`${plural(stop)} will stop syncing`}>
          {stop === 1 ? 'Its' : 'Their'} history stays and users can still ask about it.
        </Alert>
      )}
      {move.length > 0 && (
        <Alert title={`${plural(move.length)} ${move.length === 1 ? 'keeps' : 'keep'} syncing`}>
          <span className="break-words">
            {names} {move.length === 1 ? 'switches' : 'switch'} to {to ?? 'other connections'}.
          </span>
        </Alert>
      )}
      {error && <Alert tone="destructive" role="alert" title={error} />}
    </DialogContent>
  )
}

export function DisconnectButton({ connection }: { connection: Disconnecting }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Disconnect</Button>
      </DialogTrigger>
      <DisconnectDialog connection={connection} onDone={() => setOpen(false)} />
    </Dialog>
  )
}

export function ConnectionMenu({
  connection,
}: {
  connection: Disconnecting & Pick<ConnectionView, 'status'>
}) {
  const { id, email, status } = connection
  const [open, setOpen] = useState(false)
  const { pending, refresh } = useRefresh(id)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Menu>
        <MenuTrigger asChild>
          <IconButton
            aria-label={`Actions for ${email}`}
            className="relative z-10"
            disabled={pending}
          >
            {pending ? <RefreshCw className="motion-safe:animate-spin" /> : <Ellipsis />}
          </IconButton>
        </MenuTrigger>
        <MenuContent className="w-50 min-w-0">
          <MenuItem asChild>
            <Link href={`/admin/connections/${id}`}>
              <ArrowRight aria-hidden />
              Open
            </Link>
          </MenuItem>
          {status === 'connected' && (
            <MenuItem onSelect={refresh}>
              <RefreshCw aria-hidden />
              Refresh properties
            </MenuItem>
          )}
          {status !== 'disconnected' && (
            <MenuItem destructive onSelect={() => setOpen(true)}>
              <Unplug aria-hidden />
              Disconnect
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      <DisconnectDialog connection={connection} onDone={() => setOpen(false)} />
    </Dialog>
  )
}

type Picked = { title: string; note: string; key?: string }

async function readKey(file: File): Promise<Picked> {
  const refuse = (note: string) => ({ title: `${file.name} can't be used`, note })
  let json
  try {
    if (file.size < 20_000) json = JSON.parse(await file.text())
  } catch {} // not JSON, refused below
  if (json?.web || json?.installed) {
    return refuse('This is an OAuth client file. Choose a service account key.')
  }
  if (json?.type !== 'service_account' || typeof json.client_email !== 'string') {
    return refuse("This isn't a service account key. Choose the JSON file from Google Cloud.")
  }
  return {
    title: json.client_email,
    note: `${file.name}. The key is encrypted when you add it.`,
    key: JSON.stringify(json),
  }
}

export function AddServiceAccount({
  label = 'Add service account',
  ...props
}: { label?: string } & Pick<ComponentProps<typeof Button>, 'variant' | 'size'>) {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Picked>()
  const [pending, start] = useTransition()

  const add = () =>
    start(async () => {
      const path = 'google-connections/service-account'
      const { error, found = 0 } = await api<{ found: number }>('POST', path, picked?.key)
      if (error) return setPicked({ title: `${picked?.title} can't be used`, note: error })
      setOpen(false)
      toast(`Service account added. ${plural(found)} found.`)
      router.refresh()
    })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setPicked(undefined)
      }}
    >
      <DialogTrigger asChild>
        <Button {...props}>{label}</Button>
      </DialogTrigger>
      <DialogContent
        title="Add a service account"
        description="For properties you share with a robot account instead of a person."
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={add} disabled={!picked?.key || pending}>
              Add service account
            </Button>
          </>
        }
      >
        <div aria-live="polite">
          <Upload
            state={!picked ? 'empty' : picked.key ? 'file' : 'error'}
            title={picked?.title}
            note={picked?.note}
            disabled={pending}
            onChange={async (event) => {
              const input = event.currentTarget
              const file = input.files?.[0]
              if (file) setPicked(await readKey(file))
              input.value = '' // so choosing the same file again counts as a change
            }}
          />
        </div>
        <p className="text-muted-foreground">
          Then give the account&apos;s email read access in Search Console and in GA4, as you would
          for a person.
        </p>
      </DialogContent>
    </Dialog>
  )
}

/** Properties one connection can read. A switch turns the property on or off everywhere, at once. */
export function Properties({
  title,
  detail,
  properties,
  fresh = [],
}: {
  title: string
  /** Replaces "4 of 5 on" and "Turn all on". */
  detail?: string
  properties: PropertyView[]
  /** Keys of the ones the last refresh found. */
  fresh?: string[]
}) {
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [, start] = useTransition()
  const [rows, turn] = useOptimistic(properties, (now, change: { keys: string[]; on: boolean }) =>
    now.map((p) => (change.keys.includes(p.key) ? { ...p, enabled: change.on } : p)),
  )
  const isNew = (p: PropertyView) => fresh.includes(p.key)
  const sorted = [...rows.filter(isNew), ...rows.filter((p) => !isNew(p))]
  const on = rows.filter((p) => p.enabled).length

  const change = (list: PropertyView[], enabled: boolean) =>
    start(async () => {
      turn({ keys: list.map((p) => p.key), on: enabled })
      const ids = list.map((p) => p.id).join(',')
      const path = `${list[0].collection}?where[id][in]=${ids}&limit=0&depth=0`
      const answer = await api('PATCH', path, JSON.stringify({ enabled }))
      setError(answer.error)
      router.refresh()
    })

  return (
    <>
      <CardHeader
        title={title}
        detail={
          detail ??
          (on
            ? `${on} of ${rows.length} on`
            : `${rows.length} found, ${rows.length === 1 ? '' : 'all '}off`)
        }
        action={
          !detail && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Turn all ${title} on`}
              disabled={on === rows.length}
              onClick={() =>
                change(
                  rows.filter((p) => !p.enabled),
                  true,
                )
              }
            >
              Turn all on
            </Button>
          )
        }
      />
      {error && <Alert tone="destructive" role="alert" className="mx-4 mb-3" title={error} />}
      <Table className="min-w-160">
        <TableHead>
          <Th className="w-14">On</Th>
          <Th>Property</Th>
          <Th className="w-44">Permission in Google</Th>
          <Th className="w-56">Read through</Th>
        </TableHead>
        <tbody>
          {sorted.map((p) => (
            <Tr key={p.key}>
              <Td>
                <Switch
                  aria-label={p.name}
                  checked={p.enabled}
                  onCheckedChange={(enabled) => change([p], enabled)}
                />
              </Td>
              <Td>
                <TwoLines title={p.name} detail={isNew(p) ? `${p.detail}, new` : p.detail} />
              </Td>
              <Td>{p.permission}</Td>
              <Td className="text-muted-foreground">{p.through}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}
