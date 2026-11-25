import type { ConnectionRow } from '../connections/repo'
import { watchWallet } from '../wallets/watch'
import { isCexVenue, OKX_REGIONS, type OkxRegion, parseCredentials } from './cex/exchange'
import { watchCex } from './cex/watch'
import { watchCoinbase } from './coinbase/watch'
import { executeHyperliquid } from './hyperliquid/actions'
import { converter, info } from './hyperliquid/clients'
import { openHyperliquid } from './hyperliquid/open'
import { watchHyperliquid } from './hyperliquid/watch'
import { executePolymarket } from './polymarket/trading'
import { watchPolymarket } from './polymarket/watch'
import type { AccountSnapshot, VenueWatch, WatchEvents } from './types'

/**
 * Opens the right live stream for a connection. `secret` is the decrypted
 * vault value: Hyperliquid's agent key (optional: without it the connection is
 * read-only) or an exchange key as JSON (required to read private data).
 */
export function openWatch(
  conn: ConnectionRow,
  secret: string | null,
  events: WatchEvents,
): VenueWatch | null {
  if (conn.venue === 'hyperliquid') {
    const watch = watchHyperliquid({ id: conn.id, mode: conn.mode, address: conn.accountRef }, events)
    if (!secret) return watch
    const agentKey = secret as `0x${string}`
    // Which coins this network lists, for "can this call be copied here?" (loaded once, then kept).
    let listed: Set<string> | null = null
    void converter(conn.mode)
      .then(() => info[conn.mode].meta())
      .then((meta) => {
        listed = new Set(meta.universe.filter((u) => !u.isDelisted).map((u) => u.name))
      })
      .catch(() => {})
    return {
      ...watch,
      execute: (action, position) =>
        executeHyperliquid({ mode: conn.mode, user: conn.accountRef, agentKey, action, position }),
      open: async (order) => {
        const result = await openHyperliquid({ mode: conn.mode, agentKey, order })
        if (result.ok) void watch.refresh()
        return result
      },
      lists: (symbol) => (listed ? listed.has(symbol) : undefined),
    }
  }
  if (conn.venue === 'polymarket') {
    // Reading needs only the account address. Trading needs a session key the
    // owner authorised (and Polymarket confirmed); Test stays read-only.
    const canTrade = Boolean(secret) && conn.meta.sessionStatus === 'active' && conn.mode === 'live'
    const watch = watchPolymarket(
      { id: conn.id, mode: conn.mode, account: conn.accountRef, canTrade },
      events,
    )
    if (!canTrade || !secret) return watch
    return {
      ...watch,
      executePrediction: (action, holding) =>
        executePolymarket({
          connectionId: conn.id,
          account: conn.accountRef,
          sessionKey: secret,
          action,
          holding,
        }),
    }
  }
  if (conn.venue === 'gram' || conn.venue === 'trust') {
    // Reading needs only the address; sends go through the wallet session (see wallets/send).
    return watchWallet({ id: conn.id, venue: conn.venue, mode: conn.mode, address: conn.accountRef }, events)
  }
  if (!isCexVenue(conn.venue) || !secret) return null
  const creds = parseCredentials(secret)
  if (conn.venue === 'coinbase') {
    const portfolioUuid = typeof conn.meta.portfolioUuid === 'string' ? conn.meta.portfolioUuid : undefined
    return watchCoinbase({ id: conn.id, portfolioUuid }, creds, events.onSnapshot, events.onError)
  }
  const region = OKX_REGIONS.find((r) => r === conn.meta.okxRegion) as OkxRegion | undefined
  return watchCex(
    {
      id: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      okxRegion: region,
      hedgeMode: conn.meta.hedgeMode === true,
    },
    creds,
    events,
  )
}

/**
 * One read of a connection, for the hourly history sampler: open the stream,
 * take the first snapshot, close it. Null when the venue doesn't answer in time.
 */
export async function readOnce(
  conn: ConnectionRow,
  secret: string | null,
  timeoutMs: number,
): Promise<AccountSnapshot | null> {
  return new Promise((resolve) => {
    let watch: VenueWatch | null = null
    let done = false
    const finish = (snapshot: AccountSnapshot | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      // The stream may still be opening; close it on the next tick.
      setTimeout(() => watch?.stop(), 0)
      resolve(snapshot)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    watch = openWatch(conn, secret, { onSnapshot: finish, onError: () => {} })
    if (!watch) finish(null)
  })
}
