'use client'

import { ChartColumn, ChevronDown, FileKey, KeyRound, type LucideIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'

import { KeyDialog } from '../umami/actions'
import { ServiceAccountDialog } from './actions'
import { connectHref } from './shared'

const Choice = ({ icon: Icon, name, what }: { icon: LucideIcon; name: string; what: string }) => (
  <>
    <Icon aria-hidden />
    <span>
      {name}
      <span className="block text-small text-muted-foreground">{what}</span>
    </span>
  </>
)

/** Everything Almanac can read from. A new kind of account gets its line here. */
export function ConnectAccount() {
  const [open, setOpen] = useState<'robot' | 'umami' | null>(null)
  const close = () => setOpen(null)
  const line = 'h-auto py-2'
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button>
            Connect account
            <ChevronDown aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent className="w-72">
          <MenuItem asChild className={line}>
            <a href={connectHref()}>
              <Choice icon={KeyRound} name="Google account" what="Search Console and Analytics" />
            </a>
          </MenuItem>
          <MenuItem className={line} onSelect={() => setOpen('robot')}>
            <Choice icon={FileKey} name="Google service account" what="With a JSON key file" />
          </MenuItem>
          <MenuItem className={line} onSelect={() => setOpen('umami')}>
            <Choice icon={ChartColumn} name="Umami" what="Your own server, with an API key" />
          </MenuItem>
        </MenuContent>
      </Menu>
      <ServiceAccountDialog open={open === 'robot'} onOpenChange={close} />
      <Dialog open={open === 'umami'} onOpenChange={close}>
        {open === 'umami' && <KeyDialog onDone={close} />}
      </Dialog>
    </>
  )
}
