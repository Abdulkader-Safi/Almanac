import { ChevronDown, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'

/** One figure, with its change since the period before, a short note, or both. */
export function Stat({
  label,
  value,
  change,
  unit = '%',
  note,
}: {
  label: string
  value: ReactNode
  /** Negative when it got worse. */
  change?: number
  /** What `change` counts, right after the number. */
  unit?: string
  note?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3.5">
      <p className="text-small font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="text-figure">{value}</p>
        {change !== undefined && <Trend change={change} unit={unit} />}
        {note && <p className="text-small text-muted-foreground">{note}</p>}
      </div>
    </div>
  )
}

export function Trend({ change, unit = '%' }: { change: number; unit?: string }) {
  if (change === 0) {
    return <p className="text-small font-medium text-muted-foreground">No change</p>
  }
  const up = change > 0
  const Icon = up ? ChevronUp : ChevronDown
  return (
    <p
      className={`flex items-center gap-0.5 text-small font-medium ${up ? 'text-success' : 'text-destructive'}`}
    >
      <Icon aria-hidden className="size-3.5" />
      <span className="sr-only">{up ? 'up' : 'down'}</span>
      {Math.abs(change).toLocaleString('en')}
      {unit}
    </p>
  )
}
