import type { Portfolio, PortfolioHistory } from '@soba/core'
import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query'
import type { Metadata } from 'next'
import { Dashboard } from '@/components/dashboard/dashboard'
import { DemoShell } from '@/components/dashboard/demo-shell'
import { NansenCredit } from '@/components/nansen-credit'
import { API_ORIGIN } from '@/lib/config'
import { keys } from '@/lib/query-keys'

export const metadata: Metadata = {
  title: 'Live demo',
  description: 'Sōba on real public Hyperliquid and Polymarket accounts: live, read-only, no sign-in.',
}

/** The demo's numbers are re-read at most this often for the first paint; the socket keeps them live after. */
export const revalidate = 30

async function read<T>(path: string): Promise<T | undefined> {
  try {
    const response = await fetch(`${API_ORIGIN}${path}`, {
      next: { revalidate },
      signal: AbortSignal.timeout(6_000),
    })
    return response.ok ? ((await response.json()) as T) : undefined
  } catch {
    return undefined
  }
}

export default async function DemoPage() {
  const client = new QueryClient()
  const [portfolio, history] = await Promise.all([
    read<Portfolio>('/api/demo/portfolio'),
    read<PortfolioHistory>('/api/demo/history?range=1d'),
  ])
  if (portfolio) client.setQueryData(keys.portfolio('demo'), portfolio)
  if (history) client.setQueryData(keys.history('demo', '1d'), history)
  return (
    <DemoShell>
      <HydrationBoundary state={dehydrate(client)}>
        <Dashboard source="demo" />
      </HydrationBoundary>
      <NansenCredit />
    </DemoShell>
  )
}
