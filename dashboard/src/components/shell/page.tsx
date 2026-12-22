import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

/** The header bar and content column every admin page uses. `aside` sits at the right of the header. */
export function Page({
  title,
  parent,
  badge,
  aside,
  children,
}: {
  title: string
  /** The list this page was opened from. */
  parent?: { href: string; label: string }
  badge?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex h-14.75 max-w-page items-center gap-3 px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {parent && (
              <Link
                href={parent.href}
                className="flex shrink-0 items-center gap-2 rounded-sm text-title text-muted-foreground hover:text-foreground"
              >
                {parent.label}
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            )}
            <h1 className="min-w-0 truncate text-title">{title}</h1>
            {badge}
          </div>
          {aside}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-4 px-6 py-4">
        {children}
      </main>
    </>
  )
}
