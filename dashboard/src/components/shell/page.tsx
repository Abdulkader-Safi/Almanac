import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

import { Link } from '@/components/ui/link'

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
      <header className="border-b max-md:sticky max-md:top-0 max-md:z-20 max-md:bg-background max-md:pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex min-h-14.75 max-w-page items-center gap-3 px-6 max-md:flex-wrap max-md:px-4 max-md:py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 max-md:min-w-50 max-md:flex-wrap">
            {parent && (
              <Link
                href={parent.href}
                className="flex shrink-0 items-center gap-2 rounded-sm text-title text-muted-foreground hover:text-foreground"
              >
                <span className="max-md:sr-only">{parent.label}</span>
                <ChevronRight aria-hidden className="size-4 max-md:size-5 max-md:rotate-180" />
              </Link>
            )}
            {/* On a phone a badge goes under the title, which would otherwise shrink to nothing. */}
            <h1 className="min-w-0 truncate text-title max-md:flex-1 max-md:basis-[calc(100%-2rem)]">
              {title}
            </h1>
            {badge}
          </div>
          {aside && <div className="flex items-center gap-3">{aside}</div>}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-4 px-6 py-4 max-md:px-4">
        {children}
      </main>
    </>
  )
}
