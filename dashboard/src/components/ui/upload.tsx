import { CircleCheck, CircleX, KeyRound } from 'lucide-react'
import { useId, type ComponentProps } from 'react'

import { cn } from '@/lib/utils'

const states = {
  empty: { icon: KeyRound, box: 'border-input', tint: 'text-muted-foreground' },
  file: { icon: CircleCheck, box: 'border-primary', tint: 'text-success' },
  error: { icon: CircleX, box: 'border-destructive', tint: 'text-destructive' },
}

/**
 * Drop area for a service account key. The file input covers the whole box, so the browser handles
 * dropping, clicking and the keyboard. A dropped file ignores `accept`, so check the file yourself.
 */
export function Upload({
  state = 'empty',
  title = 'Drop the JSON key here',
  note = 'or click to choose the file Google Cloud gave you',
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
  state?: keyof typeof states
  title?: string
  note?: string
}) {
  const id = useId()
  const { icon: Icon, box, tint } = states[state]
  return (
    <div
      className={cn(
        'relative flex min-h-33 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-background p-6 text-center has-focus-visible:outline-2 has-focus-visible:outline-offset-2',
        box,
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-5', tint)} />
      <p id={id} className="font-medium break-all">
        {title}
      </p>
      <p
        id={`${id}-note`}
        className={cn(
          'text-small',
          state === 'error' ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {note}
      </p>
      <input
        type="file"
        accept=".json,application/json"
        aria-labelledby={id}
        aria-describedby={`${id}-note`}
        aria-invalid={state === 'error' || undefined}
        className="absolute inset-0 cursor-pointer opacity-0"
        {...props}
      />
    </div>
  )
}
