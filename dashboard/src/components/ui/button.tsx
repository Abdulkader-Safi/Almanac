import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

const off = 'disabled:border-border disabled:bg-muted disabled:text-muted-foreground'

const button = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent font-medium whitespace-nowrap disabled:cursor-not-allowed [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: `bg-primary text-primary-foreground hover:bg-primary-hover ${off}`,
        outline: `border-input bg-card text-foreground hover:bg-muted ${off}`,
        ghost:
          'text-foreground hover:bg-muted disabled:bg-transparent disabled:text-muted-foreground',
        destructive: `bg-destructive text-destructive-foreground hover:bg-destructive-hover ${off}`,
      },
      size: {
        sm: 'h-7 px-2.5 text-small',
        default: 'h-8 px-3 text-body',
        lg: 'h-10 px-4 text-body',
        icon: 'size-7',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

type Props = ComponentProps<'button'> & VariantProps<typeof button>

/** `default` is the one main action on a view. `asChild` styles a link as a button. */
export function Button({
  variant,
  size,
  asChild,
  className,
  ...props
}: Props & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp className={cn(button({ variant, size }), className)} {...props} />
}

export function IconButton({
  variant = 'ghost',
  ...props
}: Omit<Props, 'size' | 'variant'> & { 'aria-label': string; variant?: 'ghost' | 'outline' }) {
  return <Button variant={variant} size="icon" {...props} />
}
