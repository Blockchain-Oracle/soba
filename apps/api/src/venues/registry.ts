import type { ConnectionRow } from '../connections/repo'
import { isCexVenue, OKX_REGIONS, type OkxRegion, parseCredentials } from './cex/exchange'
import { watchCex } from './cex/watch'
import { watchCoinbase } from './coinbase/watch'
import { executeHyperliquid } from './hyperliquid/actions'
import { watchHyperliquid } from './hyperliquid/watch'
import type { AccountSnapshot, VenueWatch } from './types'

/**
 * Opens the right live stream for a connection. `secret` is the decrypted
 * vault value: Hyperliquid's agent key (optional: without it the connection is
 * read-only) or an exchange key as JSON (required to read private data).
 */
export function openWatch(
  conn: ConnectionRow,
  secret: string | null,
  onSnapshot: (snapshot: AccountSnapshot) => void,
  onError: (message: string) => void,
): VenueWatch | null {
  if (conn.venue === 'hyperliquid') {
    const watch = watchHyperliquid(
      { id: conn.id, mode: conn.mode, address: conn.accountRef },
      onSnapshot,
      onError,
    )
    if (!secret) return watch
    return {
      ...watch,
      execute: (action, position) =>
        executeHyperliquid({
          mode: conn.mode,
          user: conn.accountRef,
          agentKey: secret as `0x${string}`,
          action,
          position,
        }),
    }
  }
  if (!isCexVenue(conn.venue) || !secret) return null
  const creds = parseCredentials(secret)
  if (conn.venue === 'coinbase') {
    const portfolioUuid = typeof conn.meta.portfolioUuid === 'string' ? conn.meta.portfolioUuid : undefined
    return watchCoinbase({ id: conn.id, portfolioUuid }, creds, onSnapshot, onError)
  }
  const region = OKX_REGIONS.find((r) => r === conn.meta.okxRegion) as OkxRegion | undefined
  return watchCex(
    { id: conn.id, venue: conn.venue, mode: conn.mode, okxRegion: region },
    creds,
    onSnapshot,
    onError,
  )
}
