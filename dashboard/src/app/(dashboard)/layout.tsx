import type { Metadata, Viewport } from 'next'
import { Geist_Mono, Libre_Franklin } from 'next/font/google'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import './globals.css'

const sans = Libre_Franklin({ subsets: ['latin'], variable: '--font-libre-franklin' })
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: { default: 'Almanac', template: '%s | Almanac' },
  robots: { index: false },
  appleWebApp: { title: 'Almanac' },
}
/** Chosen in the account menu, for this browser. Read on the server, so no page flashes in the other theme. */
const isDark = async () => (await cookies()).get('theme')?.value === 'dark'

export const generateViewport = async (): Promise<Viewport> => ({
  themeColor: (await isDark()) ? '#0b1413' : '#ebefee', // the phone's own bar above the app
  viewportFit: 'cover', // up to the edges, with env(safe-area-inset-*) as padding
})

export default async function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={cn(sans.variable, mono.variable, (await isDark()) && 'dark')}>
      {/* Browser extensions add classes to <body> before React loads. This covers only this tag. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
