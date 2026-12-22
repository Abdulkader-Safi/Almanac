'use client'

import { X } from 'lucide-react'
import { Dialog as Radix } from 'radix-ui'
import type { ReactNode } from 'react'

import { IconButton } from './button'

export const Drawer = Radix.Root
export const DrawerTrigger = Radix.Trigger
export const DrawerClose = Radix.Close

/** A tall panel from the right, for a long list to pick from. `top` stays put while the list scrolls. */
export function DrawerContent({
  title,
  description,
  top,
  footer,
  children,
}: {
  title: string
  description: string
  top?: ReactNode
  footer: ReactNode
  children: ReactNode
}) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-50 bg-overlay" />
      <Radix.Content className="fixed inset-y-0 right-0 z-50 flex w-140 max-w-full flex-col border-l bg-card text-body text-foreground shadow-dialog">
        <div className="flex items-start gap-3 pt-4 pr-2.5 pb-3 pl-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Radix.Title className="text-heading">{title}</Radix.Title>
            <Radix.Description className="truncate text-muted-foreground">
              {description}
            </Radix.Description>
          </div>
          <Radix.Close asChild>
            <IconButton aria-label="Close">
              <X />
            </IconButton>
          </Radix.Close>
        </div>
        {top && <div className="flex flex-col gap-3 px-4 pb-3">{top}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto border-t">{children}</div>
        <div className="flex items-center gap-2 border-t bg-muted px-4 py-3">{footer}</div>
      </Radix.Content>
    </Radix.Portal>
  )
}
