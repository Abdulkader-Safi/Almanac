import type { ReactNode } from 'react'

export function Card({ children }: { children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border bg-card shadow-card">{children}</section>
  )
}

export function CardHeader({
  title,
  detail,
  action,
}: {
  title: string
  detail?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-12 items-center gap-3 py-2 pr-3 pl-4">
      <div className="min-w-0 flex-1">
        <h2 className="text-heading">{title}</h2>
        {detail && <p className="text-muted-foreground">{detail}</p>}
      </div>
      {action}
    </div>
  )
}
