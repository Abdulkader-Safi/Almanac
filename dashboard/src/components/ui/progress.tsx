import { cn } from '@/lib/utils'

const fills = { running: 'bg-primary', paused: 'bg-warning', failed: 'bg-destructive' }

/** Write the exact figure next to it. */
export function Progress({
  value,
  tone = 'running',
  label,
  className,
}: {
  /** 0 to 100. */
  value: number
  tone?: keyof typeof fills
  label: string
  className?: string
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('h-1.5 w-24 shrink-0 overflow-clip rounded-full border bg-muted', className)}
    >
      <div className={cn('h-full rounded-full', fills[tone])} style={{ width: `${value}%` }} />
    </div>
  )
}
