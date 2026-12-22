import { ChevronDown, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'

/** One figure, with either its change against the 28 days before or a short note. */
export function Stat({
  label,
  value,
  change,
  note,
}: {
  label: string
  value: ReactNode
  /** Percent, negative for a fall. */
  change?: number
  note?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3.5">
      <p className="text-small font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="text-figure">{value}</p>
        {change !== undefined && <Trend change={change} />}
        {note && <p className="text-small text-muted-foreground">{note}</p>}
      </div>
    </div>
  )
}

function Trend({ change }: { change: number }) {
  if (change === 0) return <p className="text-small font-medium text-muted-foreground">0%</p>
  const up = change > 0
  const Icon = up ? ChevronUp : ChevronDown
  return (
    <p
      className={`flex items-center gap-0.5 text-small font-medium ${up ? 'text-success' : 'text-destructive'}`}
    >
      <Icon aria-hidden className="size-3.5" />
      <span className="sr-only">{up ? 'up' : 'down'}</span>
      {Math.abs(change)}%
    </p>
  )
}
