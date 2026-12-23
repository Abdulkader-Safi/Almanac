import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

const tones = {
  info: {
    icon: Info,
    box: 'border-primary-soft-foreground bg-primary-soft',
    tint: 'text-primary-soft-foreground',
  },
  success: { icon: CircleCheck, box: 'border-success bg-success-soft', tint: 'text-success' },
  warning: { icon: TriangleAlert, box: 'border-warning bg-warning-soft', tint: 'text-warning' },
  destructive: {
    icon: CircleX,
    box: 'border-destructive bg-destructive-soft',
    tint: 'text-destructive',
  },
}

/**
 * What happened, what it stops, and one way to fix it (a small outline Button as `action`).
 * Pass `role="alert"` when it appears after something the user did.
 */
export function Alert({
  tone = 'info',
  title,
  children,
  action,
  role,
  className,
}: {
  tone?: keyof typeof tones
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  role?: 'alert' | 'status'
  className?: string
}) {
  const { icon: Icon, box, tint } = tones[tone]
  return (
    <div
      role={role}
      className={cn(
        'flex items-center gap-3 rounded-lg border px-3 py-2.5 max-md:flex-wrap',
        box,
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-4 shrink-0', tint)} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 max-md:min-w-3/5">
        <p className="font-semibold">{title}</p>
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  )
}
