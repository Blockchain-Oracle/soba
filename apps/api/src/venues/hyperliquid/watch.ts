import type { SubscriptionClient } from '@nktkas/hyperliquid'
import type { SpotClearinghouseStateResponse } from '@nktkas/hyperliquid/api/info'
import type { Mode } from '@soba/core'
import { sameQty } from '@soba/glass-format'
import type { Fill, Holding, VenueOrder, VenueWatch, WatchEvents } from '../types'
import { converter, info, type StreamPriority, streamSlots } from './clients'
import { type ClearinghouseLike, normalize } from './normalize'
import { fetchOpenOrders, fetchTwaps, type OpenOrders, ordersFrom } from './orders'
import { hyperliquidTotal } from './portfolio'
import { spotPrices } from './spot'

/**
 * How often each read runs. Hyperliquid gives an IP 1,200 weight a minute;
 * `clearinghouseState` costs 2, open orders, fills and the total 20 each. A
 * user without a stream slot costs about 24 + 20 + 20 + 42 ≈ 106 a minute.
 */
const HL_TIMING = {
  /** Without a stream: positions and marks. */
  pollPositionsMs: 5_000,
  /** Without a stream: open orders (stops) and new fills. */
  pollOrdersMs: 60_000,
  /** With a stream, orders arrive live; this only catches anything missed. */
  safetyOrdersMs: 5 * 60_000,
  /** The account total and spot balances move slowly between trades. */
  totalMs: 60_000,
  /** While a TWAP works: its progress (TWAPs aren't in the open-orders stream). */
  twapMs: 30_000,
} as const

/** Spot dust isn't worth a row. */
const MIN_HOLDING_USD = 1

/**
 * Follows a Hyperliquid account. It starts with REST reads, so the first card
 * appears at once. Then, while it holds one of the server's stream slots, it
 * streams positions, open orders and fills over the WebSocket; without a slot
 * it reads them over REST instead (positions every 5 s), and switches back and
 * forth as slots free up or are needed by someone wearing glasses.
 *
 * The total is Hyperliquid's own (`portfolio`), moved live by the change in
 * perp value since it was read: in unified accounts spot USDC also backs the
 * perps, so perp value + spot value would count the same dollars twice.
 */
export function watchHyperliquid(
  conn: { id: string; mode: Mode; address: string },
  events: WatchEvents,
  options: { priority?: StreamPriority; stream?: boolean } = {},
): VenueWatch & { watchTwaps: () => void } {
  const user = conn.address as `0x${string}`
  let latest: ClearinghouseLike | null = null
  /** When `latest` itself arrived (other updates re-emit it with a new asOf). */
  let latestAt = 0
  let positionVersion = 0
  let open: OpenOrders = { stops: [], targets: [], orders: [] }
  let ordersAt = 0
  let ordersVersion = 0
  let twaps: VenueOrder[] = []
  /** TWAPs are read only while one may be working (one placed here, or one seen running). */
  let twapWatch = false
  let total: { totalUsd: number; perpUsd: number } | null = null
  let holdings: Holding[] = []
  let freeSpotUsd: number | null = null
  /**
   * Spot and perps are one balance (unified account, portfolio margin), or two
   * (standard: money moves between them). Null until read: read as one, as before.
   */
  let oneBalance: boolean | null = null
  let stopped = false
  /** Hold the first snapshot until the total was read: a perp-only value would be wrong. */
  let ready = false
  // Size decimals per coin, so read-backs show and send the venue's exact quantity.
  let conv: Awaited<ReturnType<typeof converter>> | null = null
  void converter(conn.mode)
    .then((c) => {
      conv = c
    })
    .catch(() => {})
  /** Fills after this time are new; everything before it is history. */
  let fillsSince = Date.now()
  const seenFills = new Set<string>()

  const emit = () => {
    if (!latest || stopped || !ready) return
    const snapshot = normalize(latest, {
      connectionId: conn.id,
      mode: conn.mode,
      stops: open.stops,
      targets: open.targets,
      orders: [...open.orders, ...twaps],
      asOf: Date.now(),
      sizeDecimals: (coin) => conv?.getSzDecimals(coin),
    })
    const perpNow = Number(latest.marginSummary.accountValue)
    const withdrawable = Number(latest.withdrawable ?? 0)
    const spotUsd = freeSpotUsd ?? 0
    // One balance: free counts spot USDC, and there's nothing elsewhere to move. Two: perps trade
    // only with what's in perps, and spot USDC is a move away (`36-money-readiness.md`).
    const free = oneBalance === false ? withdrawable : Math.max(withdrawable, spotUsd)
    events.onSnapshot({
      ...snapshot,
      accountValueUsd: total ? total.totalUsd + (perpNow - total.perpUsd) : perpNow,
      freeUsd: free,
      wallets: {
        free: { name: 'perps', usd: free, coin: 'USDC' },
        elsewhere:
          oneBalance === false && spotUsd >= 0.01 ? [{ name: 'spot', usd: spotUsd, coin: 'USDC' }] : [],
        canMove: oneBalance === false,
      },
      holdings,
      positionsAt: latestAt,
      ordersAt,
      ordersValidUntil:
        ordersAt + 2 * (subscriptions.length ? HL_TIMING.safetyOrdersMs : HL_TIMING.pollOrdersMs),
    })
  }

  const report = (f: {
    oid: number
    hash: string
    tid: number
    coin: string
    side: 'B' | 'A'
    sz: string
    px: string
    time: number
    dir?: string
    startPosition?: string
    closedPnl?: string
    fee?: string
    liquidation?: { liquidatedUser?: string; markPx: string; method: 'market' | 'backstop' }
  }) => {
    const fillId = `${f.hash}:${f.tid}`
    fillsSince = Math.max(fillsSince, f.time)
    if (seenFills.has(fillId) || !events.onFill) return
    seenFills.add(fillId)
    if (seenFills.size > 500) seenFills.delete(seenFills.values().next().value as string)
    const size = Number(f.sz)
    const price = Number(f.px)
    const fill: Fill = {
      connectionId: conn.id,
      orderId: String(f.oid),
      fillId,
      market: f.coin,
      instrument: f.coin,
      side: f.side === 'B' ? 'buy' : 'sell',
      size,
      price,
      valueUsd: size * price,
      at: f.time,
      ...fillEffect(f.dir, Number(f.startPosition ?? Number.NaN), size),
      ...(f.closedPnl !== undefined && Number.isFinite(Number(f.closedPnl))
        ? { closedPnlUsd: Number(f.closedPnl) }
        : {}),
      ...(f.fee !== undefined && Number.isFinite(Number(f.fee)) ? { feeUsd: Number(f.fee) } : {}),
      // This account's own liquidation (the liquidator's side of it names someone else).
      ...(f.liquidation &&
      (!f.liquidation.liquidatedUser || f.liquidation.liquidatedUser.toLowerCase() === user.toLowerCase())
        ? { liquidated: true }
        : {}),
    }
    events.onFill(fill)
  }

  const readPositions = async () => {
    const version = ++positionVersion
    const startedAt = Date.now()
    try {
      const next = await info[conn.mode].clearinghouseState({ user })
      if (version !== positionVersion || stopped) return
      latest = next
      latestAt = startedAt
      emit()
    } catch (error) {
      events.onError(`Couldn't reach Hyperliquid: ${String(error).slice(0, 80)}`)
    }
  }

  const readOrders = async () => {
    const version = ++ordersVersion
    const startedAt = Date.now()
    try {
      const [next, nextTwaps] = await Promise.all([
        fetchOpenOrders(conn.mode, user, conn.id),
        twapWatch ? fetchTwaps(conn.mode, user, conn.id) : Promise.resolve(twaps),
      ])
      if (version !== ordersVersion || stopped) return
      ordersAt = startedAt
      open = next
      twaps = nextTwaps
      if (twapWatch && twaps.length === 0) twapWatch = false
      emit()
    } catch (error) {
      if (version === ordersVersion) {
        ordersAt = 0
        emit()
      }
      events.onError(`Couldn't read open orders: ${String(error).slice(0, 80)}`)
    }
  }

  const readFills = async () => {
    if (!events.onFill) return
    try {
      const fills = await info[conn.mode].userFillsByTime({
        user,
        startTime: fillsSince + 1,
        aggregateByTime: true,
      })
      for (const f of fills) report(f)
    } catch {
      // Fills are a nice-to-have between streams; the next read catches up.
    }
  }

  const readTotal = async () => {
    try {
      const [next, spot, prices, mode] = await Promise.all([
        hyperliquidTotal(conn.mode, user),
        info[conn.mode].spotClearinghouseState({ user }),
        spotPrices(conn.mode),
        info[conn.mode].userAbstraction({ user }).catch(() => null),
      ])
      // Unanswered: Hyperliquid lists available-after-maintenance only for one-balance accounts.
      if (mode) oneBalance = mode === 'unifiedAccount' || mode === 'portfolioMargin'
      else oneBalance ??= 'tokenToAvailableAfterMaintenance' in spot
      // The perp value at the moment the total was taken, so live moves can be added on top.
      if (next) total = { totalUsd: next.totalUsd, perpUsd: next.perpUsd }
      holdings = toHoldings(spot, prices)
      freeSpotUsd = usdcAvailable(spot)
      emit()
    } catch (error) {
      events.onError(`Couldn't read the account total: ${String(error).slice(0, 80)}`)
    }
  }

  // ── Polling (no slot) ──────────────────────────────────────────────────
  let polls: ReturnType<typeof setInterval>[] = []
  const startPolling = () => {
    if (stopped || polls.length) return
    polls = [
      setInterval(() => void readPositions(), HL_TIMING.pollPositionsMs),
      setInterval(() => void Promise.all([readOrders(), readFills()]), HL_TIMING.pollOrdersMs),
    ]
    // Catch up on anything that happened while the stream was handing over.
    void Promise.all([readPositions(), readOrders(), readFills()])
  }
  const stopPolling = () => {
    for (const p of polls) clearInterval(p)
    polls = []
  }

  // ── Streaming (with a slot) ────────────────────────────────────────────
  let subscriptions: { unsubscribe: () => Promise<void> }[] = []
  /** Bumped on every grant and revoke, so a slow subscribe from an old grant cleans itself up. */
  let generation = 0
  const unsubscribeAll = () => {
    for (const s of subscriptions) void s.unsubscribe().catch(() => {})
    subscriptions = []
  }

  const onGrant = (client: SubscriptionClient) => {
    const mine = ++generation
    stopPolling()
    void (async () => {
      try {
        const subs = [
          await client.clearinghouseState({ user }, (event) => {
            if (mine !== generation || stopped) return
            positionVersion++
            latest = event.clearinghouseState
            latestAt = Date.now()
            emit()
          }),
          await client.openOrders({ user }, (event) => {
            if (mine !== generation || stopped) return
            ordersVersion++
            ordersAt = Date.now()
            open = ordersFrom(event.orders, { connectionId: conn.id, mode: conn.mode })
            emit()
          }),
          await client.userFills({ user, aggregateByTime: true }, (event) => {
            // The first message replays recent history; only new fills count.
            if (event.isSnapshot) return
            for (const f of event.fills) report(f)
          }),
        ]
        if (mine !== generation || stopped) {
          for (const s of subs) void s.unsubscribe().catch(() => {})
          return
        }
        subscriptions = subs
        void readFills()
      } catch (error) {
        // Hyperliquid refused the stream (or the socket is down): keep the numbers coming by polling.
        if (mine !== generation) return
        ordersAt = 0
        events.onError(`Hyperliquid stream unavailable: ${String(error).slice(0, 60)}`)
        unsubscribeAll()
        startPolling()
      }
    })()
  }

  const onRevoke = () => {
    generation++
    ordersAt = 0
    ordersVersion++
    emit()
    unsubscribeAll()
    startPolling()
  }

  let slot: { setPriority: (p: StreamPriority) => void; release: () => void } | null = null

  void (async () => {
    await readPositions()
    await Promise.all([readOrders(), readTotal()])
    ready = true
    emit()
    if (stopped) return
    if (options.stream === false) startPolling()
    else slot = streamSlots[conn.mode].claim(user, options.priority ?? 'viewer', onGrant, onRevoke)
  })()

  const timers = [
    setInterval(() => void readTotal(), HL_TIMING.totalMs),
    setInterval(() => {
      if (subscriptions.length) void readOrders()
    }, HL_TIMING.safetyOrdersMs),
    // A working TWAP fills slice by slice: keep its progress current.
    setInterval(() => {
      if (twapWatch) void readOrders()
    }, HL_TIMING.twapMs),
  ]

  return {
    stop: () => {
      stopped = true
      generation++
      for (const timer of timers) clearInterval(timer)
      stopPolling()
      unsubscribeAll()
      slot?.release()
    },
    refresh: async () => {
      await Promise.all([readPositions(), readOrders(), readTotal()])
    },
    watchTwaps: () => {
      twapWatch = true
    },
    prioritise: (priority) => slot?.setPriority(priority),
  }
}

/** Spot balances worth a row, valued at the spot mark (USDC at $1), largest first. */
function toHoldings(spot: SpotClearinghouseStateResponse, prices: Map<string, number>): Holding[] {
  return spot.balances
    .map((b) => {
      const amount = Number(b.total)
      const price = b.coin === 'USDC' ? 1 : (prices.get(b.coin) ?? null)
      return { asset: b.coin, amount, valueUsd: price === null ? 0 : amount * price }
    })
    .filter((h) => h.amount > 0 && h.valueUsd >= MIN_HOLDING_USD)
    .sort((a, b) => b.valueUsd - a.valueUsd)
}

/** USDC free to use after maintenance margin (unified accounts keep perp collateral in spot). */
/**
 * Spot USDC free to use: what Hyperliquid says is available after maintenance
 * (unified and portfolio accounts), else the balance less what's on hold.
 */
function usdcAvailable(spot: SpotClearinghouseStateResponse): number | null {
  const entry = (spot as { tokenToAvailableAfterMaintenance?: [number, string][] })
    .tokenToAvailableAfterMaintenance
  const usdc = entry?.find(([token]) => token === 0)
  if (usdc) return Number(usdc[1])
  const balance = spot.balances.find((b) => b.coin === 'USDC')
  return balance ? Math.max(0, Number(balance.total) - Number(balance.hold)) : null
}

/**
 * What a perp fill did to the position, from Hyperliquid's own `dir` ("Open
 * Long", "Close Short", "Long > Short") and the position before it
 * (`startPosition`, signed). Spot fills ("Buy", "Sell") have no effect.
 */
export function fillEffect(
  dir: string | undefined,
  start: number,
  size: number,
): Pick<Fill, 'effect' | 'positionSide'> {
  if (!dir) return {}
  const flip = /^(Long|Short) > (Long|Short)$/.exec(dir)
  if (flip) return { effect: 'flipped', positionSide: flip[1] === 'Long' ? 'long' : 'short' }
  const move = /^(Open|Close) (Long|Short)$/.exec(dir)
  if (!move) return {}
  const positionSide = move[2] === 'Long' ? 'long' : 'short'
  const held = Math.abs(start)
  if (move[1] === 'Open')
    return { effect: Number.isFinite(held) && held > 0 ? 'added' : 'opened', positionSide }
  // Closing everything that was there (the same size, at the venue's precision) closes the position.
  return {
    effect: Number.isFinite(held) && (size > held || sameQty(size, held)) ? 'closed' : 'reduced',
    positionSide,
  }
}
