import { type Holding, NANSEN } from '@soba/core'
import { nansenAvailable, nansenCached, nansenRead } from './client'

/**
 * What an EVM wallet paid for what it holds, from Nansen's profiler (average
 * cost per unit over the wallet's history), so a Trust Wallet shows profit
 * and loss and not just balances. Read per chain at most once an hour; Nansen
 * allows showing it without attribution. Mainnets only: Nansen doesn't index
 * testnets, and TON (Gram) is no longer covered.
 */

/** Sōba's wallet network names → Nansen's chain names. */
const CHAIN_OF_NETWORK: Record<string, string> = {
  Ethereum: 'ethereum',
  Base: 'base',
  Arbitrum: 'arbitrum',
  Polygon: 'polygon',
  'BNB Chain': 'bnb',
}

/** History far enough back that long-held coins have a cost (Nansen defaults to 30 days). */
const HISTORY_FROM = '2020-01-01T00:00:00Z'

interface PnlRow {
  token_symbol: string
  /** Average cost of one unit, USD. */
  cost_basis_usd: number | null
}

const keyOf = (chain: string, address: string) => `pnl:${chain}:${address.toLowerCase()}`
const asked = new Map<string, number>()

function read(chain: string, address: string): void {
  const key = keyOf(chain, address)
  if (nansenCached(key)) return
  const last = asked.get(key)
  if (last && Date.now() - last < NANSEN.pnlTtlMs) return
  asked.set(key, Date.now())
  void nansenRead(key, NANSEN.pnlTtlMs, '/profiler/address/pnl', {
    address,
    chain,
    date: { from: HISTORY_FROM, to: `${new Date().toISOString().slice(0, 19)}Z` },
    filters: { show_realized: false },
    order_by: [{ field: 'holding_usd', direction: 'DESC' }],
    pagination: { page: 1, per_page: 50 },
  })
}

/**
 * The holdings with cost and profit added where Nansen has already answered;
 * the rest are asked for in the background (the wallet's next read shows them).
 * Profit is Sōba's own value minus Nansen's cost, so it matches the balance shown.
 */
export function withWalletPnl(address: string, holdings: Holding[]): Holding[] {
  if (!nansenAvailable()) return holdings
  return holdings.map((h) => {
    const chain = h.network ? CHAIN_OF_NETWORK[h.network] : undefined
    if (!chain) return h
    read(chain, address)
    const rows = nansenCached<{ data: PnlRow[] }>(keyOf(chain, address))?.value.data
    const row = rows?.find((r) => r.token_symbol.toUpperCase() === h.asset.toUpperCase())
    if (!row?.cost_basis_usd || h.valueUsd <= 0) return h
    const costUsd = row.cost_basis_usd * h.amount
    return { ...h, costUsd, pnlUsd: h.valueUsd - costUsd }
  })
}
