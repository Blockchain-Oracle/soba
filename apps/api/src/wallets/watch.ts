import { type Mode, type VenueId, WALLETS } from '@soba/core'
import { withWalletPnl } from '../nansen/wallet'
import type { AccountSnapshot, VenueWatch, WatchEvents } from '../venues/types'
import { readEvmBalances } from './evm/balances'
import { readTonBalances } from './ton/chain'

/** Wallet balances move rarely and come from keyless public APIs: once a minute is plenty. */
const POLL_MS = WALLETS.pollMs

/**
 * A wallet's balances as a snapshot like any other app's: holdings with their
 * networks, the total as its value, no positions. Gram reads TON; Trust reads
 * the mode's EVM chains (a chain that doesn't answer is named, not fatal).
 */
export function watchWallet(
  conn: { id: string; venue: VenueId; mode: Mode; address: string },
  events: WatchEvents,
): VenueWatch {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const read = async () => {
    try {
      let { holdings, missing } =
        conn.venue === 'gram'
          ? { holdings: await readTonBalances(conn.address, conn.mode), missing: [] as string[] }
          : await readEvmBalances(conn.address as `0x${string}`, conn.mode)
      if (stopped) return
      // Live EVM wallets: cost and profit per coin from Nansen, once it has answered.
      if (conn.venue === 'trust' && conn.mode === 'live') holdings = withWalletPnl(conn.address, holdings)
      const snapshot: AccountSnapshot = {
        connectionId: conn.id,
        venue: conn.venue,
        mode: conn.mode,
        accountValueUsd: holdings.reduce((sum, h) => sum + h.valueUsd, 0),
        positions: [],
        holdings,
        asOf: Date.now(),
      }
      events.onSnapshot(snapshot)
      if (missing.length) events.onError(`Couldn’t reach ${missing.join(', ')} just now`)
    } catch (error) {
      if (!stopped) events.onError(String(error instanceof Error ? error.message : error))
    }
  }

  const loop = async () => {
    await read()
    if (!stopped) timer = setTimeout(loop, POLL_MS)
  }
  void loop()

  return {
    stop: () => {
      stopped = true
      if (timer) clearTimeout(timer)
    },
    refresh: read,
  }
}
