import { cn } from '@/lib/utils'

/** Initials on a soft tile. Hidden from screen readers, because the name is always next to it. */
export function Avatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'default' }) {
  const words = name.trim().split(/\s+/)
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : '']
    .map((word) => [...word][0] ?? '')
    .join('')
    .toUpperCase()
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-primary-soft text-small font-medium text-primary-soft-foreground',
        size === 'sm' ? 'size-6' : 'size-8',
      )}
    >
      {initials}
    </span>
  )
}
