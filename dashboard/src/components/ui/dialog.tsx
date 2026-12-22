'use client'

import { X } from 'lucide-react'
import { Dialog as Radix } from 'radix-ui'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { IconButton } from './button'

export const Dialog = Radix.Root
export const DialogTrigger = Radix.Trigger
export const DialogClose = Radix.Close

export function DialogContent({
  title,
  description,
  footer,
  narrow,
  children,
}: {
  title: string
  description?: string
  footer: ReactNode
  /** For a single field or a yes or no. */
  narrow?: boolean
  children: ReactNode
}) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-50 bg-overlay" />
      <Radix.Content
        {...(!description && { 'aria-describedby': undefined })}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] -translate-1/2 flex-col overflow-hidden rounded-xl border bg-card text-body text-foreground shadow-dialog',
          narrow ? 'w-110' : 'w-120',
        )}
      >
        <div className="flex items-start gap-3 pt-4 pr-2.5 pb-3 pl-5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Radix.Title className="text-heading break-words">{title}</Radix.Title>
            {description && (
              <Radix.Description className="text-muted-foreground">{description}</Radix.Description>
            )}
          </div>
          <Radix.Close asChild>
            <IconButton aria-label="Close">
              <X />
            </IconButton>
          </Radix.Close>
        </div>
        <div className="flex flex-col gap-3 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        <div className="flex justify-end gap-2 border-t bg-muted px-5 py-3">{footer}</div>
      </Radix.Content>
    </Radix.Portal>
  )
}
