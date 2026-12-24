'use client'

import {
  Activity,
  Bell,
  BellOff,
  ChartColumn,
  ChevronsUpDown,
  Clock,
  KeyRound,
  LayoutDashboard,
  Download,
  LogOut,
  Mail,
  MenuIcon,
  Moon,
  Search,
  Sun,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { usePathname } from 'next/navigation'
import { Dialog } from 'radix-ui'
import { startTransition, useState } from 'react'

import { sendTestEmail, setTheme, signOut } from '@/app/(dashboard)/admin/actions'
import { LogoLockup } from '@/components/brand/logo'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Button, IconButton } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Link } from '@/components/ui/link'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

import { myEndpoint, useApp } from './use-app'
import { useSwipe } from './use-swipe'

const items = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/connections', label: 'Google connections', icon: KeyRound },
  { href: '/admin/gsc', label: 'GSC properties', icon: Search },
  { href: '/admin/ga4', label: 'GA4 properties', icon: Activity },
  { href: '/admin/umami', label: 'Umami', icon: ChartColumn },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/audit-log', label: 'Audit log', icon: Clock },
]

type Props = {
  id: number
  name: string
  /** A user gets only their properties and their account. */
  admin: boolean
  mcpAddress: string
  /** By href. An empty list shows no number. */
  counts: Record<string, number>
}

const forUsers = ['/admin/gsc', '/admin/ga4', '/admin/umami']
const short: Record<string, string> = { '/admin/gsc': 'GSC', '/admin/ga4': 'GA4' }
/** The pages in the bar at the bottom of a phone. It has room for four, the rest is in its menu. */
const tabs = (admin: boolean) =>
  items
    .filter(({ href }) =>
      (admin ? ['/admin', '/admin/gsc', '/admin/ga4', '/admin/users'] : forUsers).includes(href),
    )
    .map((item) => ({ ...item, label: short[item.href] ?? item.label }))
const isActive = (pathname: string, href: string) =>
  pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`))
const tab =
  'flex h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-small font-medium [&_svg]:size-5'

/** On a phone: a bar at the bottom, and the same menu in a panel from the left. */
export function Sidebar({ pushKey, ...props }: Props & { pushKey: string | null }) {
  const [open, setOpen] = useState(false)
  const app = useApp(pushKey)
  const pathname = usePathname()
  useSwipe(setOpen)
  return (
    <>
      <aside className="sticky top-0 flex h-dvh w-58 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-sidebar px-3 pt-3.5 pb-3 max-md:hidden">
        <Link href="/admin" className="self-start rounded-md px-1.5">
          <LogoLockup />
        </Link>
        <Content {...props} app={app} />
      </aside>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-sidebar pb-[env(safe-area-inset-bottom)] select-none md:hidden"
        >
          {tabs(props.admin).map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(tab, active ? 'text-primary' : 'text-muted-foreground')}
              >
                <Icon aria-hidden />
                {label}
              </Link>
            )
          })}
          <Dialog.Trigger className={cn(tab, 'text-muted-foreground')}>
            <MenuIcon aria-hidden />
            Menu
          </Dialog.Trigger>
        </nav>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay motion-safe:animate-in motion-safe:fade-in md:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto border-r bg-sidebar px-3 pt-[calc(--spacing(3)+env(safe-area-inset-top))] pb-[calc(--spacing(3)+env(safe-area-inset-bottom))] text-body text-foreground motion-safe:animate-in motion-safe:slide-in-from-left md:hidden"
          >
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <div className="flex items-center justify-between pl-1.5">
              <LogoLockup />
              <Dialog.Close asChild>
                <IconButton aria-label="Close" className="size-10 [&_svg]:size-5">
                  <X />
                </IconButton>
              </Dialog.Close>
            </div>
            <Content {...props} app={app} onNavigate={() => setOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

const help = {
  'install-first': {
    title: 'Install Almanac first',
    text: 'In Safari, tap Share, then "Add to Home Screen". Open Almanac from there and turn on notifications.',
  },
  blocked: {
    title: 'Notifications are blocked',
    text: 'Allow them for this site in the settings of your browser or phone, then open Almanac again.',
  },
}

function Content({
  id,
  name,
  admin,
  mcpAddress,
  counts,
  app,
  onNavigate,
}: Props & { app: ReturnType<typeof useApp>; onNavigate?: () => void }) {
  const pathname = usePathname()
  const toast = useToast()
  const [problem, setProblem] = useState<{ title: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const testEmail = async () => {
    setProblem(null)
    const text = await sendTestEmail().catch(() => 'Almanac did not answer. Try again.')
    if (text) setProblem({ title: 'Test email failed', text })
    else toast('Test email sent, check your inbox')
  }
  const turnOn = async () => {
    setProblem(null)
    if (app.state === 'install-first' || app.state === 'blocked') return setProblem(help[app.state])
    setBusy(true)
    const text = await app
      .turnOn()
      .catch(
        () => "This browser couldn't turn on notifications. Try again, or use another browser.",
      )
    setBusy(false)
    if (text) setProblem({ title: 'Notifications are off', text })
  }
  const switchTheme = async () => {
    setProblem(null)
    const { classList } = document.documentElement
    const dark = classList.toggle('dark') // at once, before the server has saved it
    await setTheme(dark).catch(() => {
      classList.toggle('dark', !dark)
      setProblem({ title: 'The theme did not change', text: 'Almanac did not answer. Try again.' })
    })
  }
  const canTurnOn = ['install-first', 'blocked', 'off'].includes(app.state)
  return (
    <>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
        {(admin ? items : items.filter(({ href }) => forUsers.includes(href))).map(
          ({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2.5 max-md:h-11',
                  active
                    ? 'bg-primary-soft font-medium text-primary-soft-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="flex-1 truncate">{label}</span>
                {counts[href] > 0 && <span className="text-small">{counts[href]}</span>}
              </Link>
            )
          },
        )}
      </nav>

      {canTurnOn && (
        <Button variant="outline" className="max-md:h-11" disabled={busy} onClick={turnOn}>
          <Bell aria-hidden />
          Turn on notifications
        </Button>
      )}
      <div className="flex items-start gap-2 rounded-md border bg-card py-2.5 pr-1.5 pl-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-small font-medium">MCP address</p>
          <p className="font-mono text-small wrap-anywhere text-muted-foreground">
            {mcpAddress.replace(/^https?:\/\//, '')}
          </p>
        </div>
        <CopyButton value={mcpAddress} />
      </div>

      {problem && (
        <Alert role="alert" tone="destructive" title={problem.title} className="wrap-anywhere">
          {problem.text}
        </Alert>
      )}
      <div className="border-t pt-2.5">
        <Menu>
          <MenuTrigger className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 text-left">
            <Avatar name={name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{name}</span>
              <span className="block text-small text-muted-foreground">
                {admin ? 'Admin' : 'User'}
              </span>
            </span>
            <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </MenuTrigger>
          <MenuContent side="top" align="start" className="w-52 min-w-0">
            <MenuItem asChild>
              <Link href={admin ? `/admin/users/${id}` : '/admin/account'} onClick={onNavigate}>
                <UserRound aria-hidden />
                Your account
              </Link>
            </MenuItem>
            {admin && (
              <MenuItem onSelect={testEmail}>
                <Mail aria-hidden />
                Send test email
              </MenuItem>
            )}
            <MenuItem onSelect={switchTheme}>
              <Moon aria-hidden className="dark:hidden" />
              <Sun aria-hidden className="hidden dark:block" />
              <span className="dark:hidden">Use dark theme</span>
              <span className="hidden dark:inline">Use light theme</span>
            </MenuItem>
            {app.state === 'on' && (
              <MenuItem
                onSelect={() =>
                  app.turnOff().catch(() =>
                    setProblem({
                      title: 'Notifications are still on',
                      text: 'Almanac did not answer. Try again.',
                    }),
                  )
                }
              >
                <BellOff aria-hidden />
                Turn off notifications
              </MenuItem>
            )}
            {app.install && (
              <MenuItem onSelect={app.install}>
                <Download aria-hidden />
                Install app
              </MenuItem>
            )}
            <MenuItem onSelect={() => startTransition(async () => signOut(await myEndpoint()))}>
              <LogOut aria-hidden />
              Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </>
  )
}
