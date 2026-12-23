import type { MetadataRoute } from 'next'

/** Makes Almanac installable as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/admin',
    name: 'Almanac',
    short_name: 'Almanac',
    description: 'Search Console and Analytics for your AI apps',
    start_url: '/admin',
    scope: '/',
    display: 'standalone',
    background_color: '#ebefee', // --background in globals.css
    theme_color: '#ebefee',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
