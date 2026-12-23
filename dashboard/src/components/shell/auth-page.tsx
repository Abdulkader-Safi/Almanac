import type { ReactNode } from 'react'

import { LogoLockup } from '@/components/brand/logo'
import { MoonTable } from '@/components/brand/moon'

/** The pages before sign-in: one card under the logo. */
export function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center">
      <main className="flex w-full flex-1 flex-col items-center justify-center gap-5 p-4 sm:p-6">
        <LogoLockup />
        <div className="flex w-full max-w-100 flex-col gap-4 rounded-xl border bg-card p-5 shadow-card sm:p-6">
          {children}
        </div>
      </main>
      <MoonTable date={new Date()} className="mb-5 w-260 max-lg:hidden" />
    </div>
  )
}
