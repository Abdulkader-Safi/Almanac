import { litPath, moonPhase, type PhaseName } from '@/lib/moon'
import { cn } from '@/lib/utils'

const RIGHT =
  'M24 5.25C28.9728 5.25 33.7419 7.22544 37.2583 10.7417C40.7746 14.2581 42.75 19.0272 42.75 24C42.75 28.9728 40.7746 33.7419 37.2583 37.2583C33.7419 40.7746 28.9728 42.75 24 42.75'

// Paths as exported from Figma.
const lit: Record<PhaseName, string | null> = {
  none: null,
  some: `${RIGHT}C30 38.25 33 31.65 33 24C33 16.35 30 9.75 24 5.25Z`,
  half: `${RIGHT}V5.25Z`,
  most: `${RIGHT}C18 38.25 15 31.65 15 24C15 16.35 18 9.75 24 5.25Z`,
  all: 'M24 5.25A18.75 18.75 0 1 0 24 42.75A18.75 18.75 0 1 0 24 5.25Z',
}

/** How much of the property list a user can see. Always put the count in words next to it. */
export function Phase({ phase, className }: { phase: PhaseName; className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden
      className={cn('size-4 text-primary', className)}
    >
      <circle cx="24" cy="24" r="18.75" stroke="currentColor" strokeWidth="4.5" />
      {lit[phase] && <path d={lit[phase]} fill="currentColor" />}
    </svg>
  )
}

/** This month's moon, one per day. Sign-in pages only, hidden from screen readers. */
export function MoonTable({ date, className }: { date: Date; className?: string }) {
  const [year, month, today] = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  const days = Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => i + 1)

  return (
    <div aria-hidden className={cn('flex items-end justify-between border-t pt-3', className)}>
      {days.map((day) => {
        const path = litPath(moonPhase(year, month, day))
        const isToday = day === today
        return (
          <div
            key={day}
            className={cn(
              'flex w-6 flex-col items-center gap-1 text-small text-muted-foreground',
              isToday && 'font-medium text-primary',
            )}
          >
            <svg viewBox="0 0 18 18" fill="none" className="size-4.5">
              <circle
                cx="9"
                cy="9"
                r="7.5"
                className={isToday ? 'stroke-primary' : 'stroke-input'}
              />
              {path && <path d={path} fill="currentColor" />}
            </svg>
            {day}
          </div>
        )
      })}
    </div>
  )
}
