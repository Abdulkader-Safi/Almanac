import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * Column widths go on the heads, and one head has none, so it takes the rest. Cells have 8px of
 * padding each side (16px at the table's edges), so a 190px column in Figma is `w-51.5` (206px).
 * A table with nothing to tab to needs a `label`: then the keyboard can reach it and scroll it.
 */
export function Table({
  className,
  label,
  ...props
}: ComponentProps<'table'> & { label?: string }) {
  return (
    <div
      className="relative overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
      {...(label && { role: 'region', 'aria-label': label, tabIndex: 0 })}
    >
      <table className={cn('w-full table-fixed text-left', className)} {...props} />
    </div>
  )
}

const cell = 'px-2 first:pl-4 last:pr-4'

export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b bg-muted">
      <tr>{children}</tr>
    </thead>
  )
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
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

/** 52px high, or 44px when `compact` (logs). Put a RowLink in it when the row opens a page. */
export function Tr({ compact, className, ...props }: ComponentProps<'tr'> & { compact?: boolean }) {
  return (
    <tr
      className={cn('relative border-b last:border-b-0', compact ? 'h-11' : 'h-13', className)}
      {...props}
    />
  )
}

export function Td({ className, ...props }: ComponentProps<'td'>) {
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

/** Placeholder rows while Google answers. */
export function LoadingRows({ rows = 3, columns }: { rows?: number; columns: number }) {
  return Array.from({ length: rows }, (_, i) => (
    <Tr key={i}>
      <Td colSpan={columns}>
        {i === 0 && <span className="sr-only">Loading</span>}
        <div aria-hidden className="flex items-center gap-4 motion-safe:animate-pulse">
          {['w-4', 'mr-auto w-40', 'mr-8.5 w-45', 'mr-18.5 w-35', 'mr-30.5 w-18'].map((bar) => (
            <div key={bar} className={cn('h-2.5 rounded-sm bg-border', bar)} />
          ))}
        </div>
      </Td>
    </Tr>
  ))
}
