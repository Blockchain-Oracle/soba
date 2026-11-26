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
    return [{ source: '/app/connections', destination: '/app/apps', permanent: true }]
  },
}

export default config
