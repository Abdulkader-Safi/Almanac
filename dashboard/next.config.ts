import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Nobody may put the sign-in page or the dashboard in a frame and trick people into clicking.
  headers: async () => [
    { source: '/:path*', headers: [{ key: 'X-Frame-Options', value: 'DENY' }] },
  ],
  // Temporary, so browsers don't keep it for good.
  redirects: async () => [{ source: '/', destination: '/admin', permanent: false }],
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  // How long a page that was loaded ahead may wait for its click. Next's own 5 minutes shows old numbers.
  experimental: { staleTimes: { static: 30 } },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
