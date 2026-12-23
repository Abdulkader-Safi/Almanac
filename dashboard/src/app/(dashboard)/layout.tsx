import type { Metadata, Viewport } from 'next'
import { Geist_Mono, Libre_Franklin } from 'next/font/google'
import type { ReactNode } from 'react'

import './globals.css'

const sans = Libre_Franklin({ subsets: ['latin'], variable: '--font-libre-franklin' })
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: { default: 'Almanac', template: '%s | Almanac' },
  robots: { index: false },
  appleWebApp: { title: 'Almanac' },
}
export const viewport: Viewport = {
  themeColor: '#ebefee', // the phone's own bar above the app
  viewportFit: 'cover', // up to the edges, with env(safe-area-inset-*) as padding
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      {/* Browser extensions add classes to <body> before React loads. This covers only this tag. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
