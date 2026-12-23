import { ChevronDown } from 'lucide-react'
import { useId, type ComponentProps, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

type FieldProps = {
  label: string
  /** For a search box, where the icon and placeholder already say it. Screen readers still get it. */
  hideLabel?: boolean
  hint?: ReactNode
  /** Turns the field red. Text replaces the hint; `true` is for when an alert already says it. */
  error?: string | boolean
  icon?: ReactNode
}

function Field({
  id,
  label,
  hideLabel,
  hint,
  error,
  icon,
  className,
  children,
}: FieldProps & { id: string; className?: string; children: ReactNode }) {
  const note = error !== true && error
  return (
    <div className={cn('flex w-full flex-col gap-1.5', className)}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'font-medium'}>
        {label}
      </label>
      {/* The inset ring thickens the border to 2px without moving the text. */}
      <div
        className={cn(
          'relative flex h-9 items-center gap-2 rounded-md border border-input bg-card px-2.5 inset-ring-ring focus-within:border-ring focus-within:inset-ring-1 has-disabled:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
          error &&
            'border-destructive inset-ring-1 inset-ring-destructive focus-within:border-destructive focus-within:outline-2 focus-within:outline-offset-2',
        )}
      >
        {icon}
        {children}
      </div>
      {(note || hint) && (
        <p
          id={`${id}-note`}
          className={cn('text-small', note ? 'text-destructive' : 'text-muted-foreground')}
        >
          {note || hint}
        </p>
      )}
    </div>
  )
}

const control =
  'h-full min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:text-muted-foreground max-md:text-[16px]' // an iPhone zooms in on anything smaller

function useField({ hint, error }: FieldProps) {
  const id = useId()
  return {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': (error && error !== true) || hint ? `${id}-note` : undefined,
  }
}

/** `className` goes on the whole field, label included. */
export function Input({
  label,
  hideLabel,
  hint,
  error,
  icon,
  className,
  ...props
}: FieldProps & Omit<ComponentProps<'input'>, 'id'>) {
  const field = { label, hideLabel, hint, error, icon }
  const attrs = useField(field)
  return (
    <Field {...field} id={attrs.id} className={className}>
      <input {...attrs} {...props} className={control} />
    </Field>
  )
}

export function Select({
  label,
  hideLabel,
  hint,
  error,
  icon,
  className,
  ...props
}: FieldProps & Omit<ComponentProps<'select'>, 'id'>) {
  const field = { label, hideLabel, hint, error, icon }
  const attrs = useField(field)
  return (
    <Field {...field} id={attrs.id} className={className}>
      <select {...attrs} {...props} className={cn(control, '-mr-8 appearance-none pr-8')} />
      <ChevronDown aria-hidden className="pointer-events-none" />
    </Field>
  )
}
