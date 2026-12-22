'use client'

import { Check, ChevronDown } from 'lucide-react'
import { DropdownMenu as Radix } from 'radix-ui'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export const Menu = Radix.Root
export const MenuTrigger = Radix.Trigger

const item =
  'flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 outline-hidden data-disabled:cursor-not-allowed data-disabled:text-muted-foreground data-highlighted:bg-muted [&_svg]:size-4 [&_svg]:shrink-0'

export function MenuContent({ className, ...props }: ComponentProps<typeof Radix.Content>) {
  return (
    <Radix.Portal>
      <Radix.Content
        align="end"
        sideOffset={4}
        collisionPadding={8}
        className={cn(
          'z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-54 overflow-y-auto rounded-lg border bg-card p-1 text-body text-foreground shadow-popover',
          className,
        )}
        {...props}
      />
    </Radix.Portal>
  )
}

export function MenuItem({
  destructive,
  className,
  ...props
}: ComponentProps<typeof Radix.Item> & { destructive?: boolean }) {
  return (
    <Radix.Item className={cn(item, destructive && 'text-destructive', className)} {...props} />
  )
}

/** A filter above a table: its name, the chosen value, and a menu of the others. */
export function Filter({
  name,
  value,
  options,
  onChange,
}: {
  name: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <Menu>
      <MenuTrigger className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-card pr-2 pl-2.5 whitespace-nowrap hover:bg-muted">
        <span className="text-muted-foreground">{name}</span>
        <span className="font-medium">{options.find((o) => o.value === value)?.label}</span>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </MenuTrigger>
      <MenuContent align="start">
        <Radix.RadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <Radix.RadioItem key={option.value} value={option.value} className={item}>
              <span className="flex-1">{option.label}</span>
              <Radix.ItemIndicator>
                <Check />
              </Radix.ItemIndicator>
            </Radix.RadioItem>
          ))}
        </Radix.RadioGroup>
      </MenuContent>
    </Menu>
  )
}
