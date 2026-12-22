import { cn } from '@/lib/utils'

import { CopyButton } from './copy-button'

/** A value to copy, such as the MCP address or a new password. */
export function CodeField({
  label,
  value,
  className,
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={cn('flex w-full flex-col gap-1.5', className)}>
      <p className="font-medium">{label}</p>
      <div className="flex min-h-9 items-center gap-2 rounded-md border bg-muted py-0.75 pr-1 pl-2.5">
        <code className="min-w-0 flex-1 font-mono text-small break-all">{value}</code>
        <CopyButton value={value} />
      </div>
    </div>
  )
}
