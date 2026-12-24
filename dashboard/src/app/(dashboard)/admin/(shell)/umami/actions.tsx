'use client'

import { Ellipsis, KeyRound, RefreshCw, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition, type ComponentProps } from 'react'

import { Alert } from '@/components/ui/alert'
import { Button, IconButton } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'

import { plural } from '../connections/words'
import type { Connection } from './data'

/** Adds a server, or gives a known one a new key. Mounted only while open, so it starts empty. */
export function KeyDialog({ server, onDone }: { server?: Connection; onDone: () => void }) {
  const router = useRouter()
  const toast = useToast()
  const [name, setName] = useState(server?.name ?? '')
  const [url, setUrl] = useState(server?.url ?? '')
  const [key, setKey] = useState('')
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const connect = () =>
    start(async () => {
      const body = JSON.stringify({ name, url, key })
      const answer = await api<{ found: number }>('POST', 'umami-connections/connect', body)
      if (answer.error) return setError(answer.error)
      onDone()
      toast(server ? 'New key saved.' : `Connected. ${plural(answer.found ?? 0)} found.`)
      router.refresh()
    })
  return (
    <DialogContent
      title={server ? `New key for ${server.name}` : 'Connect Umami'}
      description="Almanac only reads from it. The key is encrypted when you save it."
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button form="umami" disabled={pending}>
            {server ? 'Save key' : 'Connect'}
          </Button>
        </>
      }
    >
      <form
        id="umami"
        className="flex flex-col gap-3.5"
        onSubmit={(event) => {
          event.preventDefault()
          connect()
        }}
      >
        {error && <Alert tone="destructive" role="alert" title={error} />}
        <Input
          label="Name"
          required
          maxLength={100}
          autoComplete="off"
          hint="Tells your Umami servers apart in the lists."
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          label="Link"
          required
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://umami.example.com"
          hint={server && 'For another link, connect it as a new server.'}
          readOnly={Boolean(server)}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <Input
          label="API key"
          required
          type="password"
          autoComplete="new-password"
          hint="In Umami: Settings, then API keys. Umami shows a new key once."
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
      </form>
    </DialogContent>
  )
}

export function ConnectUmami(props: Pick<ComponentProps<typeof Button>, 'variant'>) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button {...props}>Connect Umami</Button>
      </DialogTrigger>
      {open && <KeyDialog onDone={() => setOpen(false)} />}
    </Dialog>
  )
}

export function NewKey({ server }: { server: Connection }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Enter new key for ${server.name}`}>
          Enter new key
        </Button>
      </DialogTrigger>
      {open && <KeyDialog server={server} onDone={() => setOpen(false)} />}
    </Dialog>
  )
}

function RemoveDialog({
  server: { id, name, properties },
  onDone,
}: {
  server: Connection & { properties: number }
  onDone: () => void
}) {
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const remove = () =>
    start(async () => {
      const answer = await api('POST', `umami-connections/${id}/remove`)
      if (answer.error) return setError(answer.error)
      onDone()
      router.refresh()
    })
  return (
    <DialogContent
      title={`Remove ${name}?`}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">Keep it</Button>
          </DialogClose>
          <Button variant="destructive" onClick={remove} disabled={pending}>
            Remove
          </Button>
        </>
      }
    >
      <p>
        Almanac deletes the saved key and takes {plural(properties)} off this page and off the lists
        of your users. Nothing changes in Umami itself.
      </p>
      {error && <Alert tone="destructive" role="alert" title={error} />}
    </DialogContent>
  )
}

export function ServerMenu({ server }: { server: Connection & { properties: number } }) {
  const router = useRouter()
  const toast = useToast()
  const [dialog, setDialog] = useState<'key' | 'remove' | null>(null)
  const [pending, start] = useTransition()
  const close = () => setDialog(null)
  const refresh = () =>
    start(async () => {
      const path = `umami-connections/${server.id}/refresh`
      const { error, added } = await api<{ added: number }>('POST', path)
      toast(
        error ??
          (added
            ? `${plural(added, 'new property', 'new properties')} found`
            : 'No new properties'),
      )
      router.refresh()
    })
  return (
    <Dialog open={dialog !== null} onOpenChange={(open) => !open && close()}>
      <Menu>
        <MenuTrigger asChild>
          <IconButton aria-label={`Actions for ${server.name}`} disabled={pending}>
            {pending ? <RefreshCw className="motion-safe:animate-spin" /> : <Ellipsis />}
          </IconButton>
        </MenuTrigger>
        <MenuContent className="w-50 min-w-0">
          <MenuItem onSelect={refresh}>
            <RefreshCw aria-hidden />
            Look for properties
          </MenuItem>
          <MenuItem onSelect={() => setDialog('key')}>
            <KeyRound aria-hidden />
            Enter new key
          </MenuItem>
          <MenuItem destructive onSelect={() => setDialog('remove')}>
            <Trash2 aria-hidden />
            Remove
          </MenuItem>
        </MenuContent>
      </Menu>
      {dialog === 'key' && <KeyDialog server={server} onDone={close} />}
      {dialog === 'remove' && <RemoveDialog server={server} onDone={close} />}
    </Dialog>
  )
}
