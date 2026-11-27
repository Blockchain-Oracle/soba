import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const monorepoRoot = fileURLToPath(new URL('../../', import.meta.url))

const config: NextConfig = {
  // Standalone server for the Coolify Docker image.
  output: 'standalone',
  outputFileTracingRoot: monorepoRoot,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@soba/brand', '@soba/core', '@soba/glass-format'],
  reactStrictMode: true,
  // No floating dev badge over the phone tab bar.
  devIndicators: false,
  poweredByHeader: false,
  // Renamed pages keep their old addresses working.
  async redirects() {
    return [
      { source: '/app/connections', destination: '/app?connect=apps', permanent: true },
      // R6-9: five places. Old pages land on the tab that took them over.
      { source: '/app/shortcuts', destination: '/app/automate', permanent: true },
      { source: '/app/alerts', destination: '/app/automate?tab=prices', permanent: true },
      { source: '/app/telegram', destination: '/app/settings?tab=telegram', permanent: true },
      { source: '/app/glasses', destination: '/app/settings?tab=glasses', permanent: true },
      // Swap and Earn live on each app's page now.
      { source: '/app/swap', destination: '/app', permanent: true },
      { source: '/app/earn', destination: '/app', permanent: true },
      // A coin's trading view lives in Markets.
      { source: '/app/trade', destination: '/app/markets', permanent: true },
      { source: '/app/trade/:symbol', destination: '/app/markets/:symbol', permanent: true },
    ]
  },
}

export default config
