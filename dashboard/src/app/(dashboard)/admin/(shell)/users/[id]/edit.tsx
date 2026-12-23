'use client'

import { Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { startTransition, useState, useTransition } from 'react'

import { Page } from '@/components/shell/page'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { AssignedRow, DetailRow, PickRow } from '@/components/ui/card-rows'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from '@/components/ui/drawer'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Link } from '@/components/ui/link'
import { Switch } from '@/components/ui/switch'
import { Time } from '@/components/ui/time'
import { useToast } from '@/components/ui/toast'
import { api, type Problem } from '@/lib/api'
import { suggestPassword } from '@/lib/suggestPassword'

import { firstName, titles, type Kind, type Options, type PropertyOption } from '../data'
import { AccountFields, icons, toggled, type Account } from '../fields'
import { AccountBadge, EveryProperty } from '../shared'

type UserView = Account &
  Record<Kind, number[]> & {
    id: number
    disabled: boolean
    disabledAt: string | null
    createdAt: string
    createdBy: string | null
    first: boolean
    /** Names of the AI apps they are signed in with. */
    apps: string[]
    lastQuestion: string | null
  }

const nothing: Record<Kind, number[]> = { gscProperties: [], ga4Properties: [] }
const saved = 'Saved. Counts from the next question.'

export function EditUser({
  user,
  options,
  self,
  onlyAdmin,
}: {
  user: UserView
  options: Options
  self: boolean
  onlyAdmin: boolean
}) {
  const router = useRouter()
  const toast = useToast()
  const [account, setAccount] = useState<Account>({
    name: user.name,
    email: user.email,
    role: user.role,
  })
  const [removed, setRemoved] = useState(nothing)
  const [problem, setProblem] = useState<Problem>({})
  const [pending, start] = useTransition()
  const first = firstName(user.name)

  /** Saves at once and loads the page's data again. Marks for removal in `kinds` are done with. */
  const save = async (data: object, message: string, kinds: Kind[] = [], query = '') => {
    const answer = await api('PATCH', `users/${user.id}?depth=0${query}`, JSON.stringify(data))
    if (!answer.error) {
      toast(message)
      startTransition(() => {
        setRemoved((now) => ({ ...now, ...Object.fromEntries(kinds.map((kind) => [kind, []])) }))
        router.refresh()
      })
    }
    return answer
  }
  const without = (kind: Kind) => user[kind].filter((id) => !removed[kind].includes(id))
  // Only the lists with a mark: the other may have changed in another tab.
  const marked = (Object.keys(titles) as Kind[]).filter((kind) => removed[kind].length)

  return (
    <Page
      title={user.name}
      parent={{ href: '/admin/users', label: 'Users' }}
      badge={<AccountBadge disabled={user.disabled} />}
      aside={
        <>
          <NewPassword
            name={first}
            self={self}
            save={(password, signOut) =>
              save(
                { password },
                `New password set for ${first}`,
                [],
                signOut ? '&signOutApps=true' : '',
              )
            }
          />
          {!self && <DeleteUser user={user} />}
          <Button form="account" disabled={pending}>
            Save changes
          </Button>
        </>
      }
    >
      {user.disabled && (
        <Alert tone="warning" title={`${first} can't sign in`}>
          AI apps that were signed in stop working on their next question. The property list is kept
          for when you turn access back on.
        </Alert>
      )}
      {problem.error && !['name', 'email', 'role'].some((f) => problem.fields?.[f]) && (
        <Alert tone="destructive" role="alert" title={problem.error} />
      )}
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-[min(100%,--spacing(140))] flex-1 flex-col gap-4">
          {account.role === 'admin' ? (
            <Card>
              <EveryProperty options={options} />
            </Card>
          ) : (
            (Object.keys(titles) as Kind[]).map((kind) => (
              <Assigned
                key={kind}
                kind={kind}
                name={user.name}
                options={options[kind]}
                assigned={user[kind]}
                removed={removed[kind]}
                onToggle={(id) => setRemoved({ ...removed, [kind]: toggled(removed[kind], id) })}
                save={(ids) => save({ [kind]: ids }, saved, [kind])}
              />
            ))
          )}
        </div>
        <div className="flex w-full shrink-0 md:w-90 flex-col gap-4">
          <Card>
            <CardHeader title="Account" />
            <AccountFields
              value={account}
              onChange={setAccount}
              errors={problem.fields}
              onSubmit={() =>
                start(async () => {
                  const lists = Object.fromEntries(marked.map((kind) => [kind, without(kind)]))
                  setProblem(await save({ ...account, ...lists }, saved, marked))
                })
              }
            />
          </Card>
          <Card>
            <CardHeader
              title="Can sign in"
              detail={
                onlyAdmin ? (
                  'You are the only admin, so this stays on'
                ) : user.disabled && user.disabledAt ? (
                  <>
                    Off since <Time value={user.disabledAt} />
                  </>
                ) : (
                  'Turn off to cut access at once'
                )
              }
              action={
                <Switch
                  aria-label="Can sign in"
                  checked={!user.disabled}
                  disabled={onlyAdmin || pending}
                  onCheckedChange={(on) =>
                    start(async () => {
                      const message = on ? `${first} can sign in again` : `${first} is disabled`
                      setProblem(await save({ disabled: !on }, message))
                    })
                  }
                />
              }
            />
          </Card>
          <Card>
            <CardHeader
              title="Activity"
              action={
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/admin/audit-log?user=${user.id}`}>
                    See {self ? 'your' : 'their'} calls
                  </Link>
                </Button>
              }
            />
            <dl>
              <DetailRow label="Last question">
                {user.lastQuestion ? <Time value={user.lastQuestion} /> : 'None yet'}
              </DetailRow>
              <DetailRow label="Signed in with">{user.apps.join(', ') || 'No AI app'}</DetailRow>
              <DetailRow label="Created">
                <Time value={user.createdAt} dateOnly />
                {user.createdBy ? ` by ${user.createdBy}` : user.first && ', first admin'}
              </DetailRow>
            </dl>
          </Card>
        </div>
      </div>
    </Page>
  )
}

function Assigned({
  kind,
  name,
  options,
  assigned,
  removed,
  onToggle,
  save,
}: {
  kind: Kind
  name: string
  options: PropertyOption[]
  assigned: number[]
  removed: number[]
  onToggle: (id: number) => void
  save: (ids: number[]) => Promise<Problem>
}) {
  const [open, setOpen] = useState(false)
  const rows = options.filter((p) => assigned.includes(p.id))
  const on = options.filter((p) => p.on)
  return (
    <Card>
      <CardHeader
        title={titles[kind]}
        detail={`${rows.filter((p) => p.on).length} of ${on.length}`}
        action={
          <Drawer open={open} onOpenChange={setOpen}>
            <DrawerTrigger asChild>
              <Button variant="outline" size="sm" aria-label={`Change ${titles[kind]}`}>
                Change
              </Button>
            </DrawerTrigger>
            {open && (
              <Picker
                title={titles[kind]}
                name={name}
                options={on}
                start={assigned.filter((id) => !removed.includes(id))}
                save={save}
                onDone={() => setOpen(false)}
              />
            )}
          </Drawer>
        }
      />
      {rows.map((p) => (
        <AssignedRow
          key={p.id}
          property={p.name}
          type={p.detail}
          history={p.on ? p.history : 'Turned off for everyone'}
          removed={removed.includes(p.id)}
          onToggle={() => onToggle(p.id)}
        />
      ))}
      {!rows.length && (
        <EmptyState icon={icons[kind]} title={`No ${titles[kind]}`}>
          {firstName(name)} can&apos;t ask about{' '}
          {kind === 'gscProperties' ? 'searches or clicks' : 'visits or events'}.
        </EmptyState>
      )}
    </Card>
  )
}

/** Mounted only while the drawer is open, so it starts from the saved list every time. */
function Picker({
  title,
  name,
  options,
  start: before,
  save,
  onDone,
}: {
  title: string
  name: string
  options: PropertyOption[]
  start: number[]
  save: (ids: number[]) => Promise<Problem>
  onDone: () => void
}) {
  const [picked, setPicked] = useState(before)
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const shown = options.filter((p) =>
    `${p.name} ${p.detail}`.toLowerCase().includes(text.trim().toLowerCase()),
  )
  return (
    <DrawerContent
      title={title}
      description={`For ${name}. Counts from the next question.`}
      top={
        <>
          <Input
            label="Find a property"
            hideLabel
            type="search"
            placeholder="Find a property"
            icon={<Search aria-hidden />}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {error && <Alert tone="destructive" role="alert" title={error} />}
        </>
      }
      footer={
        <>
          <p className="flex-1 text-muted-foreground">
            {options.filter((p) => picked.includes(p.id)).length} of {options.length} picked
          </p>
          <DrawerClose asChild>
            <Button variant="outline">Cancel</Button>
          </DrawerClose>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const answer = await save(picked)
                if (answer.error) setError(answer.error)
                else onDone()
              })
            }
          >
            Save
          </Button>
        </>
      }
    >
      {shown.map((p) => (
        <PickRow
          key={p.id}
          property={p.name}
          type={p.detail}
          history={p.history}
          checked={picked.includes(p.id)}
          onCheckedChange={() => setPicked(toggled(picked, p.id))}
        />
      ))}
      {!shown.length && (
        <EmptyState icon={Search} title={options.length ? 'No property matches' : 'Nothing is on'}>
          {options.length
            ? 'Try another name.'
            : 'Turn a property on under Google connections, then assign it here.'}
        </EmptyState>
      )}
    </DrawerContent>
  )
}

function NewPassword({
  name,
  self,
  save,
}: {
  name: string
  self: boolean
  save: (password: string, signOut: boolean) => Promise<Problem>
}) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [signOut, setSignOut] = useState(true)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setPassword(next ? suggestPassword() : '')
        setSignOut(true)
        setError(undefined)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Set a new password</Button>
      </DialogTrigger>
      <DialogContent
        narrow
        title={self ? 'Set a new password for yourself' : `Set a new password for ${name}`}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button form="new-password" disabled={pending}>
              Set password
            </Button>
          </>
        }
      >
        <form
          id="new-password"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            start(async () => {
              const answer = await save(password, signOut)
              if (answer.error) setError(answer.error)
              else setOpen(false)
            })
          }}
        >
          <Input
            label="New password"
            required
            autoComplete="off"
            spellCheck={false}
            hint={
              self
                ? 'The old one stops working at once. Copy this one before you save.'
                : `The old one stops working at once. Send this one to ${name} yourself.`
            }
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={error}
          />
          <label className="flex cursor-pointer gap-2.5">
            <Checkbox
              aria-describedby="sign-out-note"
              aria-label={`Sign out ${self ? 'your' : 'their'} AI apps too`}
              checked={signOut}
              onCheckedChange={(on) => setSignOut(on === true)}
            />
            <span>
              Sign out {self ? 'your' : 'their'} AI apps too
              <span id="sign-out-note" className="block text-small text-muted-foreground">
                {self ? 'You' : 'They'} sign in again with the new password.
              </span>
            </span>
          </label>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteUser({ user: { id, name } }: { user: UserView }) {
  const router = useRouter()
  const toast = useToast()
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()
  const remove = () =>
    start(async () => {
      const answer = await api('DELETE', `users/${id}?depth=0`)
      if (answer.error) return setError(answer.error)
      toast(`${name} is deleted`)
      router.push('/admin/users')
      router.refresh()
    })
  return (
    <Dialog onOpenChange={() => setError(undefined)}>
      <DialogTrigger asChild>
        <Button variant="outline">Delete</Button>
      </DialogTrigger>
      <DialogContent
        narrow
        title={`Delete ${name}?`}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">Keep user</Button>
            </DialogClose>
            <Button variant="destructive" onClick={remove} disabled={pending}>
              Delete user
            </Button>
          </>
        }
      >
        <p>
          {firstName(name)} can&apos;t sign in again and their AI apps stop working. Their audit log
          entries stay, with their email. This can&apos;t be undone.
        </p>
        <Alert title="Only pausing access?">
          Turn off &quot;Can sign in&quot; instead and keep the property list.
        </Alert>
        {error && <Alert tone="destructive" role="alert" title={error} />}
      </DialogContent>
    </Dialog>
  )
}
