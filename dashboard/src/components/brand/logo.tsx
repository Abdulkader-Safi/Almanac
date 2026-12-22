import Image from 'next/image'

import { cn } from '@/lib/utils'

const files = { tile: '/logo.svg', plain: '/logo-plain.svg', reversed: '/logo-plain-reversed.svg' }

/** Decorative by default. Pass alt when no name stands beside it. */
export function LogoMark({
  size,
  variant = 'tile',
  alt = '',
}: {
  size: number
  variant?: keyof typeof files
  alt?: string
}) {
  return <Image src={files[variant]} width={size} height={size} alt={alt} unoptimized />
}

export function LogoLockup({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2 text-title', className)}>
      <Image src="/logo-26.svg" width={26} height={26} alt="" unoptimized />
      almanac
    </span>
  )
}
