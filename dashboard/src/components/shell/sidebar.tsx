'use client'

import {
  Activity,
  ChevronsUpDown,
  Clock,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Search,
  UserRound,
  Users,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { startTransition, useState } from 'react'

import { sendTestEmail, signOut } from '@/app/(dashboard)/admin/actions'
import { LogoLockup } from '@/components/brand/logo'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { CopyButton } from '@/components/ui/copy-button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

const items = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/connections', label: 'Google connections', icon: KeyRound },
  { href: '/admin/gsc', label: 'GSC properties', icon: Search },
  { href: '/admin/ga4', label: 'GA4 properties', icon: Activity },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/audit-log', label: 'Audit log', icon: Clock },
]

export function Sidebar({
  id,
  name,
  mcpAddress,
  counts,
}: {
  id: number
  name: string
  mcpAddress: string
  /** By href. An empty list shows no number. */
  counts: Record<string, number>
}) {
  const pathname = usePathname()
  const toast = useToast()
  const [mailProblem, setMailProblem] = useState<string | null>(null)
  const testEmail = async () => {
    setMailProblem(null)
    const problem = await sendTestEmail().catch(() => 'Almanac did not answer. Try again.')
    if (problem) setMailProblem(problem)
    else toast('Test email sent, check your inbox')
  }
  return (
    <aside className="sticky top-0 flex h-dvh w-58 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-sidebar px-3 pt-3.5 pb-3">
      <Link href="/admin" className="self-start rounded-md px-1.5">
        <LogoLockup />
      </Link>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`))
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2.5',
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
        })}
      </nav>

      <div className="flex items-center gap-2 rounded-md border bg-card py-2.5 pr-1.5 pl-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-small font-medium">MCP address</p>
          <p className="truncate font-mono text-small text-muted-foreground">
            {mcpAddress.replace(/^https?:\/\//, '')}
          </p>
        </div>
        <CopyButton value={mcpAddress} />
      </div>

      {mailProblem && (
        <Alert role="alert" tone="destructive" title="Test email failed" className="wrap-anywhere">
          {mailProblem}
        </Alert>
      )}
      <div className="border-t pt-2.5">
        <Menu>
          <MenuTrigger className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 text-left">
            <Avatar name={name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{name}</span>
              <span className="block text-small text-muted-foreground">Admin</span>
            </span>
            <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </MenuTrigger>
          <MenuContent side="top" align="start" className="w-52 min-w-0">
            <MenuItem asChild>
              <Link href={`/admin/users/${id}`}>
                <UserRound aria-hidden />
                Your account
              </Link>
            </MenuItem>
            <MenuItem onSelect={testEmail}>
              <Mail aria-hidden />
              Send test email
            </MenuItem>
            <MenuItem onSelect={() => startTransition(signOut)}>
              <LogOut aria-hidden />
              Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </aside>
  )
}
