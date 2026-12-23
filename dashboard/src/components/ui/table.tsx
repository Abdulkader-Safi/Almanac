import { ChevronRight } from 'lucide-react'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

import { Link } from './link'

/**
 * shadcn's table in our theme. Use it through `DataTable`, which sorts and has pages. A table with
 * nothing to tab to needs a `label`: then the keyboard can reach it and scroll it.
 */
export function Table({
  className,
  label,
  ...props
}: ComponentProps<'table'> & { label?: string }) {
  return (
    <div
      className="relative w-full overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
      {...(label && { role: 'region', 'aria-label': label, tabIndex: 0 })}
    >
      <table className={cn('w-full table-fixed text-left', className)} {...props} />
    </div>
  )
}

const cell = 'px-2 first:pl-4 last:pr-4'

export function TableHeader({ className, ...props }: ComponentProps<'thead'>) {
  return <thead className={cn('border-b bg-muted', className)} {...props} />
}

export function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return <tbody className={cn('[&_tr:last-child]:border-b-0', className)} {...props} />
}

export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return <tr className={cn('relative border-b', className)} {...props} />
}

export function TableHead({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn(
        cell,
        'h-8.5 text-small font-medium whitespace-nowrap text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn(cell, 'truncate', className)} {...props} />
}

/** The chevron at the end of a row. Its link covers the row; `z-10 relative` keeps a switch above it. */
export function RowLink({ label, ...props }: ComponentProps<typeof Link> & { label: string }) {
  return (
    <Link
      {...props}
      aria-label={label}
      className="block text-muted-foreground after:absolute after:inset-0 focus-visible:outline-hidden focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
    >
      <ChevronRight className="size-4" />
    </Link>
  )
}
