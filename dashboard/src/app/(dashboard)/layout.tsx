import type { Metadata } from 'next'
import { Geist_Mono, Libre_Franklin } from 'next/font/google'
import type { ReactNode } from 'react'

import './globals.css'

const sans = Libre_Franklin({ subsets: ['latin'], variable: '--font-libre-franklin' })
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: { default: 'Almanac', template: '%s | Almanac' },
  robots: { index: false },
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
