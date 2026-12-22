import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Our type sizes have their own names. Without this, "text-body text-primary" loses one of the two.
const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: ['display', 'figure', 'title', 'heading', 'body-lg', 'body', 'small'] },
  },
})

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))
