'use client'

import type { Mode, PortfolioConnection } from '@soba/core'
import { useMemo, useState } from 'react'
import { useAssetStats } from '@/lib/hl-market'
import { useMe, usePerps, usePortfolio } from '@/lib/queries'

/** Logins that can open trades, Hyperliquid first (the only one with TWAPs). */
function tradable(connections: PortfolioConnection[]): PortfolioConnection[] {
  return connections
    .filter((c) => c.capabilities.can.includes('open'))
    .sort((a, b) => Number(b.venue === 'hyperliquid') - Number(a.venue === 'hyperliquid'))
}

/**
 * Where an order for this coin would go, and the prices that go with it: the
 * logins that can open trades in the mode you're viewing, the one picked, the
 * network its prices come from (Practice trades Hyperliquid Testnet), the
 * coin's market and its live stats. Shared by the trade page and the rail.
 */
export function useTradeVenue(symbol: string) {
  const me = useMe()
  const portfolio = usePortfolio('me')
  const viewMode: Mode = portfolio.data?.mode ?? me.data?.viewMode ?? 'live'
  const connections = portfolio.data?.connections ?? []
  const canOpen = useMemo(() => tradable(connections), [connections])
  const [picked, setPicked] = useState<string | null>(null)
  const selected = canOpen.find((c) => c.connectionId === picked) ?? canOpen[0] ?? null
  // Exchange orders are priced like Hyperliquid's mainnet; Hyperliquid logins use their own network.
  const network: Mode = selected && selected.venue !== 'hyperliquid' ? 'live' : (selected?.mode ?? viewMode)
  const perps = usePerps(network)
  const market = perps.data?.find((m) => m.symbol === symbol)
  const stats = useAssetStats(symbol, network)
  const mark = stats ? (stats.mid ?? stats.mark) : (market?.price ?? null)
  const offReason =
    connections.find((c) => c.venue === 'hyperliquid' && !c.capabilities.can.includes('open'))?.capabilities
      .off ?? null
  return {
    viewMode,
    connections,
    canOpen,
    selected,
    pick: setPicked,
    network,
    perps,
    market,
    stats,
    mark,
    offReason,
    /** The coin isn't listed on this network (known only once the list loaded). */
    unlisted: Boolean(perps.data && !market),
    /** Your logins are still being read: don't say "connect" yet. */
    loading: portfolio.isPending,
  }
}
