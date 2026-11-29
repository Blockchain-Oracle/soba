'use client'

import type { Mode, PortfolioConnection } from '@soba/core'
import { useMemo, useState } from 'react'
import { appsFor, useCan } from '@/lib/graph'
import { useAssetStats } from '@/lib/hl-market'
import { useMe, usePerps, usePortfolio } from '@/lib/queries'

/** Logins that can open trades, Hyperliquid first (the only one with TWAPs). */
function tradable(connections: PortfolioConnection[]): PortfolioConnection[] {
  return appsFor(connections, 'open').sort(
    (a, b) => Number(b.venue === 'hyperliquid') - Number(a.venue === 'hyperliquid'),
  )
}

/**
 * Where an order for this coin would go, and the prices that go with it: the
 * logins that can open trades in the mode you're viewing, the one picked, the
 * network its prices come from (Practice trades Hyperliquid Testnet), the
 * coin's market and its live stats. Shared by the trade page and the rail.
 */
/** `initial` picks the app first (from an app page's "New trade"); otherwise Hyperliquid leads. */
export function useTradeVenue(symbol: string, initial: string | null = null) {
  const me = useMe()
  const portfolio = usePortfolio('me')
  const knownMode = portfolio.data?.mode ?? me.data?.viewMode
  const viewMode: Mode = knownMode ?? 'live'
  const connections = portfolio.data?.connections ?? []
  const canOpen = useMemo(() => tradable(connections), [connections])
  const [picked, setPicked] = useState<string | null>(initial)
  const selected = canOpen.find((c) => c.connectionId === picked) ?? canOpen[0] ?? null
  // Exchange orders are priced like Hyperliquid's mainnet; Hyperliquid logins use their own network.
  const network: Mode = selected && selected.venue !== 'hyperliquid' ? 'live' : (selected?.mode ?? viewMode)
  const perps = usePerps(network)
  const market = perps.data?.find((m) => m.symbol === symbol)
  const stats = useAssetStats(symbol, network)
  const mark = stats ? (stats.mid ?? stats.mark) : (market?.price ?? null)
  const blocked = useCan('open', selected?.connectionId)?.condition ?? null
  return {
    viewMode,
    /** Real or Practice is known (until then, nothing should name it). */
    modeKnown: knownMode !== undefined,
    connections,
    canOpen,
    selected,
    pick: setPicked,
    network,
    perps,
    market,
    stats,
    mark,
    blocked,
    /** The coin isn't listed on this network (known only once the list loaded). */
    unlisted: Boolean(perps.data && !market),
    /** Your logins are still being read: don't say "connect" yet. */
    loading: portfolio.isPending,
  }
}
