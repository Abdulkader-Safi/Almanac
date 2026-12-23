import type { ReactNode } from 'react'

import { Card, CardHeader } from '@/components/ui/card'

import { ShareChart, type Share } from './charts'

/** The change of a figure, in percent. */
export const moved = (now: number, then?: number) => {
  if (then === undefined) return {}
  return then ? { change: Math.round(((now - then) / then) * 100) } : { note: 'none before' }
}

/** Says when a part has no saved days, or only some, instead of showing numbers that look complete. */
export function Saved({
  title,
  missing,
  days,
  children,
}: {
  title: string
  missing: number
  days: number
  children: ReactNode
}) {
  if (!missing) return children
  if (missing >= days) return <Missing title={title}>Not saved yet for these dates.</Missing>
  return (
    <div className="flex flex-col gap-2">
      {children}
      <p className="text-small text-muted-foreground">
        {title}: {days - missing} of {days} days saved, so the real numbers are higher.
      </p>
    </div>
  )
}

export function Bars({ title, by, rows }: { title: string; by: string; rows: Share[] }) {
  return (
    <Card>
      <CardHeader title={title} detail={`By ${by.toLowerCase()}`} />
      <div className="px-4 pt-1 pb-4">
        {rows.length ? (
          <ShareChart title={`${by}: ${title.toLowerCase()}`} rows={rows} />
        ) : (
          <p className="text-muted-foreground">Nothing in this period.</p>
        )}
      </div>
    </Card>
  )
}

export const Missing = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card>
    <CardHeader title={title} />
    <p className="px-4 pb-4 text-muted-foreground">{children}</p>
  </Card>
)
