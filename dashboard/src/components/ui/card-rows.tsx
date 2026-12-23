import { X } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { Button, IconButton } from './button'
import { Checkbox } from './checkbox'
import { Link } from './link'

/** A name with a muted line under it. Used in table cells and card rows. */
export function TwoLines({
  title,
  detail,
  className,
}: {
  title: ReactNode
  detail: ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-w-0 flex-1', className)}>
      <p className="truncate font-medium">{title}</p>
      <p className="truncate text-small text-muted-foreground">{detail}</p>
    </div>
  )
}

/** A link that covers the row or card around it, which has to be `relative`. */
export function CoverLink(props: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      className="after:absolute after:inset-0 focus-visible:outline-hidden focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
    />
  )
}

/** Label and value in a details card. Goes inside a `<dl>`. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 border-t px-4 py-2.25">
      <dt className="w-30 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  )
}

/** A name on the left and its state on the right. With `href` the whole row is a link. */
export function CardRow({
  title,
  detail,
  href,
  children,
}: {
  title: ReactNode
  detail: ReactNode
  href?: string
  children?: ReactNode
}) {
  return (
    <div className="relative flex h-13 items-center gap-4 border-b bg-card px-4 last:border-b-0">
      <TwoLines title={href ? <CoverLink href={href}>{title}</CoverLink> : title} detail={detail} />
      {children}
    </div>
  )
}

/** A property a user can ask about. Removing only marks it, until the page is saved. */
export function AssignedRow({
  property,
  type,
  history,
  removed,
  onToggle,
}: {
  property: string
  type: string
  history: string
  removed: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex h-12 items-center gap-4 border-b bg-card px-4 last:border-b-0">
      <TwoLines
        title={removed ? <del>{property}</del> : property}
        detail={type}
        className={removed ? 'text-muted-foreground' : undefined}
      />
      {removed ? (
        <>
          <p className="text-small whitespace-nowrap text-muted-foreground">
            Removed when you save
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Undo removing ${property}`}
            onClick={onToggle}
          >
            Undo
          </Button>
        </>
      ) : (
        <>
          <p className="font-mono text-small whitespace-nowrap text-muted-foreground max-sm:hidden">
            {history}
          </p>
          <IconButton type="button" aria-label={`Remove ${property}`} onClick={onToggle}>
            <X />
          </IconButton>
        </>
      )}
    </div>
  )
}

/** A row in the property picker. Clicking anywhere on it ticks the box. */
export function PickRow({
  property,
  type,
  history,
  checked,
  onCheckedChange,
}: {
  property: string
  type: string
  history: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <label
      className={cn(
        'flex h-12 cursor-pointer items-center gap-3 border-b px-4 last:border-b-0',
        checked ? 'bg-primary-soft' : 'bg-card',
      )}
    >
      <Checkbox checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} />
      <TwoLines title={property} detail={type} />
      <span className="font-mono text-small whitespace-nowrap text-muted-foreground max-sm:hidden">
        {history}
      </span>
    </label>
  )
}
