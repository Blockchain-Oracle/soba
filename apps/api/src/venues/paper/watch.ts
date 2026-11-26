import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { ConnectionRow } from '../../connections/repo'
import { mergeConnectionMeta } from '../../connections/repo'
import { coins } from '../../market/coins'
import { info } from '../hyperliquid/clients'
import type {
  AccountSnapshot,
  ActionResult,
  Fill,
  OpenOrder,
  OpenResult,
  VenueWatch,
  WatchEvents,
} from '../types'
import {
  ordersOf,
  PAPER,
  type PaperFill,
  type PaperState,
  paperClose,
  paperEquity,
  paperMargin,
  paperMark,
  paperOpen,
  paperTick,
  paperTrigger,
  positionAt,
  readPaper,
  rememberDecimals,
  seedPaper,
} from './state'

/**
 * The sandbox's venue (plan R5-6): a paper Hyperliquid account priced from
 * live Hyperliquid Mainnet mids (the shared `coins` feed), nudged per coin by
 * the visitor. It answers like the real venue: snapshots, fills with their
 * order ids, closed P/L and fees, so the engine, the lens and every page run
 * unchanged. Its state lives in the connection's `meta.paper`, so it survives
 * the engine sleeping between visits.
 */

/** How often prices re-mark the account at most (the feed sends about one update a second). */
const TICK_MS = 1_000
/** Changes are saved this long after the last one (and when the watch stops). */
const SAVE_MS = 1_500
/** A fill reaches the engine this long after its order returns, as the venue's stream does. */
const FILL_DELAY_MS = 150
/** Mainnet's coin list (leverage caps, size decimals) is re-read at most this often. */
const META_MS = 60 * 60_000

interface Listed {
  maxLeverage: number
  szDecimals: number
}
let listed: Map<string, Listed> | null = null
let listedAt = 0
let listing: Promise<void> | null = null

/** Mainnet's perps, once an hour: what the sandbox can open, and at what leverage. */
function loadListed(): Promise<void> {
  if (listed && Date.now() - listedAt < META_MS) return Promise.resolve()
  listing ??= info.live
    .meta()
    .then((meta) => {
      listed = new Map(
        meta.universe
          .filter((u) => !u.isDelisted)
          .map((u) => [u.name, { maxLeverage: u.maxLeverage, szDecimals: u.szDecimals }]),
      )
      rememberDecimals(Object.fromEntries([...listed].map(([coin, l]) => [coin, l.szDecimals])))
      listedAt = Date.now()
    })
    .finally(() => {
      listing = null
    })
  return listing
}

/** A paper watch also answers "what's the price here?" and takes the visitor's "what if". */
export interface PaperWatch extends VenueWatch {
  mark: (symbol: string) => number | null
  nudge: (symbol: string, offset: number) => void
}

export function watchPaper(conn: ConnectionRow, events: WatchEvents): PaperWatch {
  // Every read is stamped strictly later than the one before: the engine trusts a position only when
  // it was read after a send, and this account can answer within the same millisecond as the send.
  let stamped = 0
  const at = () => {
    stamped = Math.max(Date.now(), stamped + 1)
    return { connectionId: conn.id, mode: conn.mode, asOf: stamped }
  }
  let state: PaperState | null = readPaper(conn.meta.paper)
  let stopped = false
  let lastTick = 0
  let tickTimer: ReturnType<typeof setTimeout> | null = null
  let saveTimer: ReturnType<typeof setTimeout> | null = null

  const save = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(flush, SAVE_MS)
  }
  const flush = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
    if (!state) return
    // A copy: the live object keeps changing while the write is in flight.
    void mergeConnectionMeta(conn.id, { paper: structuredClone(state) }).catch((error) =>
      events.onError(`Couldn’t save the sandbox: ${String(error).slice(0, 120)}`),
    )
  }

  const mid = (coin: string) => coins.quote(coin).price
  const markOf = (coin: string): number | null => {
    const price = mid(coin)
    return state && price !== null ? paperMark(state, coin, price) : null
  }
  const marks = (): Record<string, number> => {
    const out: Record<string, number> = {}
    for (const p of state?.positions ?? []) {
      const m = markOf(p.coin)
      if (m !== null) out[p.coin] = m
    }
    return out
  }

  /** As the venue reports it: the engine's `Fill`, on its order's id. */
  const report = (fill: PaperFill, orderId = fill.id, liquidated = false) => {
    const out: Fill = {
      connectionId: conn.id,
      orderId,
      fillId: fill.id,
      market: fill.coin,
      side: fill.side,
      size: fill.size,
      price: fill.price,
      valueUsd: fill.size * fill.price,
      at: Date.now(),
      effect: fill.effect,
      positionSide: fill.positionSide,
      ...(fill.closedPnlUsd !== undefined ? { closedPnlUsd: fill.closedPnlUsd } : {}),
      feeUsd: fill.feeUsd,
      ...(liquidated ? { liquidated: true } : {}),
    }
    setTimeout(() => {
      if (!stopped) events.onFill?.(out)
    }, FILL_DELAY_MS)
  }

  const snapshot = () => {
    if (!state) return
    const now = at()
    const m = marks()
    const positions = state.positions.flatMap((p) => {
      const mark = m[p.coin]
      return mark === undefined ? [] : [positionAt(p, mark, now)]
    })
    const out: AccountSnapshot = {
      connectionId: conn.id,
      venue: 'hyperliquid',
      mode: conn.mode,
      accountValueUsd: paperEquity(state, m),
      freeUsd: state.cash,
      positions,
      orders: ordersOf(state, now),
      asOf: now.asOf,
      positionsAt: now.asOf,
      ordersAt: now.asOf,
      ordersValidUntil: now.asOf + 60_000,
    }
    events.onSnapshot(out)
  }

  /** Re-mark: fire what the price crossed, then report the account. */
  const tick = () => {
    if (stopped || !state) return
    lastTick = Date.now()
    const fired = paperTick(state, marks())
    for (const e of fired) report(e.fill, e.trigger?.id ?? e.fill.id, e.kind === 'liquidation')
    if (fired.length) save()
    snapshot()
  }
  const onPrices = () => {
    if (tickTimer) return
    const wait = Math.max(0, TICK_MS - (Date.now() - lastTick))
    tickTimer = setTimeout(() => {
      tickTimer = null
      tick()
    }, wait)
  }

  const unsubscribe = coins.subscribe(onPrices)
  // A new guest's account is seeded around today's prices; a saved one carries on.
  void Promise.all([coins.ready(), loadListed().catch(() => {})])
    .then(() => {
      if (stopped) return
      if (!state) {
        const BTC = mid('BTC')
        const ETH = mid('ETH')
        const SOL = mid('SOL')
        if (BTC === null || ETH === null || SOL === null) {
          events.onError('No Hyperliquid prices yet')
          return
        }
        state = seedPaper({ BTC, ETH, SOL })
        flush()
      }
      tick()
    })
    .catch((error) => events.onError(`No Hyperliquid prices: ${String(error).slice(0, 120)}`))

  /** Every change: re-mark now (so the engine sees it at once) and save. */
  const changed = () => {
    save()
    tick()
  }

  /** The live mark, waiting once for the feed when it has nothing yet. */
  const markNow = async (coin: string): Promise<number | null> => {
    if (mid(coin) === null) await coins.ready().catch(() => {})
    return markOf(coin)
  }

  const execute: VenueWatch['execute'] = async (action, position): Promise<ActionResult> => {
    if (!state) return { ok: false, headline: 'The sandbox is still starting' }
    const coin = position.instrument
    const held = state.positions.find((p) => p.coin === coin && p.side === position.side)
    if (!held)
      return { ok: false, outcome: 'rejected', headline: 'Order rejected', detail: 'No position to change' }
    const mark = await markNow(coin)
    if (mark === null) return { ok: false, headline: `No price for ${coin} right now` }
    switch (action.kind) {
      case 'close': {
        const size = action.percent >= 100 ? held.size : (action.size ?? held.size * (action.percent / 100))
        const fill = paperClose(state, coin, position.side, size, mark)
        if (!fill)
          return { ok: false, outcome: 'rejected', headline: 'Order rejected', detail: 'Nothing to close' }
        report(fill)
        changed()
        return {
          ok: true,
          headline: `Closed ${formatQty(fill.size)} ${coin}`,
          detail: `at ${formatUsdPrice(fill.price)}`,
          venueRef: fill.id,
          filled: fill.size,
          avgPrice: fill.price,
        }
      }
      case 'stop':
      case 'target': {
        const against = action.kind === 'stop'
        const below = (position.side === 'long') === against
        const away = action.distancePct / 100
        const price = action.price ?? mark * (below ? 1 - away : 1 + away)
        const trigger = paperTrigger(state, coin, position.side, action.kind, price)
        if (!trigger) return { ok: false, headline: 'Order rejected', detail: 'No position to protect' }
        changed()
        return {
          ok: true,
          headline: `${against ? 'Stop' : 'Target'} set at ${formatUsdPrice(price)}`,
          detail: position.symbol,
          venueRef: trigger.id,
        }
      }
      case 'clearStop':
      case 'clearTarget': {
        const kind = action.kind === 'clearStop' ? 'stop' : 'target'
        const now = held[kind]
        // Only the reviewed one (by its trigger), never whatever else sits there now.
        if (
          now &&
          action.price !== undefined &&
          Math.abs(now.price - action.price) > Math.abs(action.price) * 1e-6
        )
          return { ok: false, headline: 'Not sent', detail: `That ${kind} changed: review it again` }
        if (!now) return { ok: true, headline: `No ${kind} to clear`, detail: position.symbol }
        paperTrigger(state, coin, position.side, kind, null)
        changed()
        return {
          ok: true,
          headline: `${kind === 'stop' ? 'Stop' : 'Target'} cleared`,
          detail: position.symbol,
        }
      }
      case 'margin': {
        if (!paperMargin(state, coin, position.side, action.deltaUsd)) {
          return action.deltaUsd > 0
            ? {
                ok: false,
                outcome: 'rejected',
                headline: 'Not enough free cash',
                detail: 'Close something first',
              }
            : { ok: false, outcome: 'rejected', headline: 'Too little margin left', detail: 'Remove less' }
        }
        changed()
        const verb = action.deltaUsd >= 0 ? 'Added' : 'Removed'
        return { ok: true, headline: `${verb} $${Math.abs(action.deltaUsd)} margin`, detail: position.symbol }
      }
      case 'leverage': {
        // Isolated: the margin held moves to what the new leverage needs on the entry notional.
        const max = listed?.get(coin)?.maxLeverage ?? action.leverage
        const leverage = Math.max(1, Math.min(action.leverage, max))
        const before = Math.round((held.entry * held.size) / held.margin)
        const delta = (held.entry * held.size) / leverage - held.margin
        if (!paperMargin(state, coin, position.side, delta)) {
          return {
            ok: false,
            outcome: 'rejected',
            headline: 'Not enough free cash',
            detail: `for ${leverage}x`,
          }
        }
        changed()
        return {
          ok: true,
          headline: `Leverage ${before}x to ${leverage}x`,
          detail: `${position.symbol} ${position.side} · isolated${leverage < action.leverage ? ` · ${max}x is the most` : ''}`,
        }
      }
    }
  }

  const open = async (order: OpenOrder): Promise<OpenResult> => {
    if (!state) return { ok: false, headline: 'The sandbox is still starting' }
    if (order.orderType && order.orderType !== 'market')
      return { ok: false, headline: 'Not placed', detail: 'The sandbox trades at market only' }
    const coin = order.symbol.toUpperCase()
    await loadListed().catch(() => {})
    const market = listed?.get(coin)
    if (listed && !market) return { ok: false, headline: `${coin} isn’t on Hyperliquid` }
    const mark = await markNow(coin)
    if (mark === null) return { ok: false, headline: `No price for ${coin} right now` }
    if (order.reduceOnly) {
      const held = state.positions.find((p) => p.coin === coin && p.side !== order.side)
      if (!held) return { ok: false, headline: 'Not filled', detail: 'Nothing to reduce' }
      const fill = paperClose(state, coin, held.side, order.sizeUsd / mark, mark)
      if (!fill) return { ok: false, headline: 'Not filled', detail: 'Nothing to reduce' }
      report(fill)
      changed()
      const verb = fill.side === 'buy' ? 'Bought back' : 'Sold'
      return {
        ok: true,
        headline: `${verb} ${formatQty(fill.size)} ${coin}`,
        detail: `at ${formatUsdPrice(fill.price)}`,
        venueRef: fill.id,
        fillPrice: fill.price,
        size: fill.size,
      }
    }
    // The margin stays what was asked even when the leverage is capped (as on Hyperliquid).
    const leverage = Math.max(1, Math.min(Math.floor(order.leverage), market?.maxLeverage ?? order.leverage))
    const notional = (order.sizeUsd / order.leverage) * leverage
    const made = paperOpen(state, coin, order.side, notional, leverage, mark)
    if ('refused' in made) return { ok: false, headline: 'Not filled', detail: made.refused }
    const { fill } = made
    // Protection from the reviewed prices, or from distances placed off the fill.
    const long = order.side === 'long'
    const stop =
      order.stop ??
      (order.protectPct?.stop != null
        ? fill.price * (1 + (long ? -1 : 1) * (order.protectPct.stop / 100))
        : null)
    const target =
      order.takeProfit ??
      (order.protectPct?.target != null
        ? fill.price * (1 + (long ? 1 : -1) * (order.protectPct.target / 100))
        : null)
    if (stop !== null) paperTrigger(state, coin, order.side, 'stop', stop)
    if (target !== null) paperTrigger(state, coin, order.side, 'target', target)
    const legs = [stop !== null ? 'stop' : null, target !== null ? 'target' : null].filter(Boolean)
    report(fill)
    changed()
    return {
      ok: true,
      headline: `Opened ${formatQty(fill.size)} ${coin} ${order.side}`,
      detail: `at ${formatUsdPrice(fill.price)} · ${leverage}x isolated${legs.length ? ` · ${legs.join(' and ')} set` : ''}`,
      venueRef: fill.id,
      fillPrice: fill.price,
      size: fill.size,
      leverage,
    }
  }

  return {
    stop: () => {
      stopped = true
      unsubscribe()
      if (tickTimer) clearTimeout(tickTimer)
      if (saveTimer) flush()
    },
    refresh: async () => tick(),
    execute,
    open,
    cancel: async (order) => {
      if (!state) return { ok: false, headline: 'The sandbox is still starting' }
      const p = state.positions.find((x) => x.stop?.id === order.orderId || x.target?.id === order.orderId)
      if (!p) return { ok: false, headline: 'Already gone', detail: 'That order isn’t waiting any more' }
      const kind = p.stop?.id === order.orderId ? 'stop' : 'target'
      paperTrigger(state, p.coin, p.side, kind, null)
      changed()
      return {
        ok: true,
        headline: `${kind === 'stop' ? 'Stop' : 'Target'} cancelled`,
        venueRef: order.orderId,
      }
    },
    lists: (symbol) => (listed ? listed.has(symbol.toUpperCase()) : undefined),
    maxLeverage: (symbol) => listed?.get(symbol.toUpperCase())?.maxLeverage,
    mark: (symbol) => markOf(symbol.toUpperCase()),
    nudge: (symbol, offset) => {
      if (!state) return
      const coin = symbol.toUpperCase()
      const clamped = Math.max(-PAPER.maxOffset, Math.min(PAPER.maxOffset, offset))
      if (clamped === 0) delete state.offsets[coin]
      else state.offsets[coin] = clamped
      changed()
    },
  }
}
