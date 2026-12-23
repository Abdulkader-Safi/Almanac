'use client'

import { CircleCheck } from 'lucide-react'
import { Toast as Radix } from 'radix-ui'
import { createContext, use, useState, type ReactNode } from 'react'

const ToastContext = createContext<(message: string) => void>(() => {})

/** `const toast = useToast()`, then `toast('User created')`. For things that worked; use Alert for errors. */
export const useToast = () => use(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  // ponytail: one toast at a time, a new one replaces the last. Keep a list if they start to overlap.
  const [toast, setToast] = useState<{ id: number; message: string }>()

  return (
    <ToastContext value={(message) => setToast((last) => ({ id: (last?.id ?? 0) + 1, message }))}>
      <Radix.Provider duration={5000}>
        {children}
        {toast && (
          <Radix.Root
            key={toast.id}
            className="pointer-events-auto flex items-center gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 shadow-popover data-[state=closed]:hidden motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
          >
            <CircleCheck aria-hidden className="size-4 shrink-0 text-success" />
            <Radix.Title className="font-medium">{toast.message}</Radix.Title>
          </Radix.Root>
        )}
        <Radix.Viewport className="pointer-events-none fixed right-0 bottom-0 left-0 md:left-58 z-50 flex justify-center p-6 max-md:bottom-[calc(--spacing(14)+env(safe-area-inset-bottom))]" />
      </Radix.Provider>
    </ToastContext>
  )
}
