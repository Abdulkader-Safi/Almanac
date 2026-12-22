'use client'

import { Switch as Radix } from 'radix-ui'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/** Takes effect right away, with no save button. */
export function Switch({ className, ...props }: ComponentProps<typeof Radix.Root>) {
  return (
    <Radix.Root
      className={cn(
        'flex h-4.5 w-8 shrink-0 cursor-pointer items-center rounded-full bg-input px-0.5 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary motion-safe:transition-colors',
        className,
      )}
      {...props}
    >
      <Radix.Thumb className="size-3.5 rounded-full bg-card data-[state=checked]:translate-x-3.5 data-[state=checked]:bg-primary-foreground motion-safe:transition-transform" />
    </Radix.Root>
  )
}
