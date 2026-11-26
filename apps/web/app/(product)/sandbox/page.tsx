import type { Metadata } from 'next'
import { SandboxPage } from '@/components/sandbox/sandbox-page'

export const metadata: Metadata = {
  title: 'Sandbox',
  description:
    'Try Sōba with practice money on live Hyperliquid prices: virtual glasses, the real app, no sign-up.',
}

export default function Page() {
  return <SandboxPage />
}
