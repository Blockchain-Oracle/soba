import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const monorepoRoot = fileURLToPath(new URL('../../', import.meta.url))

const config: NextConfig = {
  // Standalone server for the Coolify Docker image.
  output: 'standalone',
  outputFileTracingRoot: monorepoRoot,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@soba/core', '@soba/glass-format'],
  reactStrictMode: true,
  poweredByHeader: false,
}

export default config
