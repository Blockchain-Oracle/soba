import { supportsNetwork } from '@soba/core'
import type { ConnectionRow } from '../connections/repo'
import { watchWallet } from '../wallets/watch'
import { cexEarn } from './cex/earn'
import { isCexVenue, OKX_REGIONS, type OkxRegion, parseCredentials } from './cex/exchange'
import { watchCex } from './cex/watch'
import { watchCoinbase } from './coinbase/watch'
import { cancelHyperliquid, executeHyperliquid } from './hyperliquid/actions'
import { converter, info } from './hyperliquid/clients'
import { hlpTransfer, hyperliquidEarn } from './hyperliquid/earn'
import { openHyperliquid } from './hyperliquid/open'
import { findHyperliquidOrder } from './hyperliquid/orders'
import {
  HL_QUOTE,
  spotCoins,
  spotHistory,
  spotMid,
  swapHyperliquid,
  transferHyperliquid,
} from './hyperliquid/swap'
import { watchHyperliquid } from './hyperliquid/watch'
import { watchPaper } from './paper/watch'
import { tradingAvailability } from './polymarket/region'
import {
  cancelPolymarketOrder,
  executePolymarket,
  listPolymarketOrders,
  placePolymarketBet,
} from './polymarket/trading'
import { watchPolymarket } from './polymarket/watch'
import type { AccountSnapshot, VenueWatch, WatchEvents, WatchPriority } from './types'

/**
 * Opens the right live stream for a connection. `secret` is the decrypted
 * vault value: Hyperliquid's agent key (optional: without it the connection is
 * read-only) or an exchange key as JSON (required to read private data).
 */
export function openWatch(
  conn: ConnectionRow,
  secret: string | null,
  events: WatchEvents,
  options: { priority?: WatchPriority; stream?: boolean } = {},
): VenueWatch | null {
  if (!supportsNetwork(conn.venue, conn.mode)) return null
  // The sandbox's paper account (a guest's only connection): priced from Mainnet, nothing is sent anywhere.
  if (conn.venue === 'hyperliquid' && conn.meta.paper !== undefined) return watchPaper(conn, events)
  if (conn.venue === 'hyperliquid') {
    const hl = watchHyperliquid({ id: conn.id, mode: conn.mode, address: conn.accountRef }, events, options)
    // Earn reads for every account; HLP moves only with Sōba's agent (the owner signs staking on the website).
    const earnOf = (snapshot: AccountSnapshot | undefined) =>
      hyperliquidEarn({
        connectionId: conn.id,
        mode: conn.mode,
        user: conn.accountRef as `0x${string}`,
        spotHype: snapshot?.holdings?.find((h) => h.asset === 'HYPE')?.amount ?? 0,
        withdrawableUsd: snapshot?.freeUsd ?? null,
        agent: Boolean(secret),
      })
    const watch = {
      ...hl,
      earn: earnOf,
      findOrder: (clientRef: string) => findHyperliquidOrder(conn.mode, conn.accountRef, clientRef),
    }
    if (!secret) return watch
    const agentKey = secret as `0x${string}`
    // Which coins this network lists and their leverage caps, for "can this be opened here?" (loaded once).
    let listed: Map<string, number> | null = null
    void converter(conn.mode)
      .then(() => info[conn.mode].meta())
      .then((meta) => {
        listed = new Map(meta.universe.filter((u) => !u.isDelisted).map((u) => [u.name, u.maxLeverage]))
      })
      .catch(() => {})
    // The spot coins it can swap against USDC (loaded once).
    let swappable: string[] | null = null
    void spotCoins(conn.mode)
      .then((coins) => {
        swappable = coins
      })
      .catch(() => {})
    return {
      ...watch,
      execute: (action, position, send) =>
        executeHyperliquid({
          mode: conn.mode,
          user: conn.accountRef,
          agentKey,
          action,
          position,
          clientRef: send?.clientRef,
        }),
      open: async (order) => {
        const result = await openHyperliquid({ mode: conn.mode, agentKey, order })
        if (result.ok && order.orderType === 'twap') watch.watchTwaps()
        if (result.ok) void watch.refresh()
        return result
      },
      cancel: async (order) => {
        const result = await cancelHyperliquid({ mode: conn.mode, agentKey, order })
        if (result.ok) void watch.refresh()
        return result
      },
      earnMove: async (order) => {
        if (order.product.key !== 'hlp' || conn.mode !== 'live')
          return { ok: false, headline: 'Sōba can’t move this one', detail: 'Do it on the website' }
        const result = await hlpTransfer({
          agentKey,
          isDeposit: order.action === 'deposit',
          usd: order.amount,
        })
        if (result.ok) void hl.refresh()
        return result
      },
      lists: (symbol) => (listed ? listed.has(symbol) : undefined),
      maxLeverage: (symbol) => listed?.get(symbol),
      swap: async (order) => {
        const result = await swapHyperliquid({ mode: conn.mode, agentKey, order })
        if (result.ok) void watch.refresh()
        return result
      },
      transfer: async (order) => {
        // The account's own address, never one passed in: a move can't leave the account.
        const result = await transferHyperliquid({
          mode: conn.mode,
          agentKey,
          principal: conn.accountRef as `0x${string}`,
          order,
        })
        if (result.ok) void watch.refresh()
        return result
      },
      swapCoins: () => swappable ?? undefined,
      quoteCoin: HL_QUOTE,
      spotPrice: (coin) => spotMid(conn.mode, coin),
      spotHistory: (coin, range) => spotHistory(conn.mode, coin, range),
    }
  }
  if (conn.venue === 'polymarket') {
    void tradingAvailability().catch(() => {})
    // Reading needs only the account address. Trading needs a session key the
    // owner authorised (and Polymarket confirmed); Test stays read-only.
    const canTrade = Boolean(secret) && conn.meta.sessionStatus === 'active' && conn.mode === 'live'
    const session =
      canTrade && secret ? { connectionId: conn.id, account: conn.accountRef, sessionKey: secret } : null
    const watch = watchPolymarket(
      { id: conn.id, mode: conn.mode, account: conn.accountRef, canTrade },
      events,
      session ? () => listPolymarketOrders({ ...session, mode: conn.mode }) : undefined,
    )
    if (!session) return watch
    return {
      ...watch,
      executePrediction: (action, holding) => executePolymarket({ ...session, action, holding }),
      placeBet: (order) => placePolymarketBet({ ...session, order }),
      cancel: (order) =>
        order.cancellable === false
          ? Promise.resolve({
              ok: false,
              headline: 'Placed on Polymarket itself',
              detail: 'Cancel it there: only the owner can',
            })
          : cancelPolymarketOrder({ ...session, order }),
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
    return watchCoinbase(
      { id: conn.id, portfolioUuid, spot: conn.meta.spot === true },
      creds,
      events.onSnapshot,
      events.onError,
    )
  }
  const region = OKX_REGIONS.find((r) => r === conn.meta.okxRegion) as OkxRegion | undefined
  const savings = cexEarn({ connectionId: conn.id, venue: conn.venue, mode: conn.mode, creds, region })
  const cex = watchCex(
    {
      id: conn.id,
      credentialId: conn.secretId,
      venue: conn.venue,
      mode: conn.mode,
      okxRegion: region,
      hedgeMode: conn.meta.hedgeMode === true,
      spot: conn.meta.spot === true,
      transfer: conn.meta.transfer === true,
    },
    creds,
    events,
  )
  if (!savings) return cex
  return {
    ...cex,
    earn: (snapshot) => savings.earn(snapshot?.holdings ?? []),
    earnMove: async (order) => {
      const result = await savings.earnMove(order)
      if (result.ok) void cex.refresh()
      return result
    },
  }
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
    // One read: REST only, so it never takes a live stream from someone watching.
    watch = openWatch(conn, secret, { onSnapshot: finish, onError: () => {} }, { stream: false })
    if (!watch) finish(null)
  })
}
