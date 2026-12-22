import type { ReactNode } from 'react'

/** The header bar and content column every admin page uses. `aside` sits at the right of the header. */
export function Page({
  title,
  aside,
  children,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex h-14.75 max-w-page items-center gap-3 px-6">
          <h1 className="min-w-0 flex-1 truncate text-title">{title}</h1>
          {aside}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-4 px-6 py-4">
        {children}
      </main>
    </>
  )
}
