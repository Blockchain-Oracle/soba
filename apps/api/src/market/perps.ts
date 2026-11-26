import type { Mode, PerpMarket } from '@soba/core'
import { info } from '../venues/hyperliquid/clients'

/**
 * Hyperliquid's perp markets for the website's Markets page: price, 24-hour
 * change, volume, funding, open interest and leverage for every listed coin
 * (one `metaAndAssetCtxs` read, shared by every visitor), plus a 24-hour
 * sparkline for the busiest ones. Each network has its own list (Practice is
 * Testnet, with its own coins and prices).
 *
 * Weight: the list costs 20 a read, at most every LIST_MS; a sparkline costs
 * about 21 per coin and lives for SPARK_MS, so the top SPARK_COINS add about
 * 21 a minute per network while people look.
 */
const LIST_MS = 30_000
const SPARK_MS = 30 * 60_000
const SPARK_COINS = 40
const SPARK_HOURS = 24
/** Candle reads at once: polite to Hyperliquid's per-IP budget. */
const SPARK_CONCURRENCY = 4

interface ListCache {
  at: number
  read: Promise<PerpMarket[]>
}
const lists: Partial<Record<Mode, ListCache>> = {}
const sparks: Record<Mode, Map<string, { at: number; points: number[] }>> = {
  live: new Map(),
  test: new Map(),
}
const loading: Record<Mode, Set<string>> = { live: new Set(), test: new Set() }

async function readList(mode: Mode): Promise<PerpMarket[]> {
  const [meta, ctxs] = await info[mode].metaAndAssetCtxs()
  const markets: PerpMarket[] = []
  meta.universe.forEach((asset, i) => {
    const ctx = ctxs[i]
    if (!ctx || asset.isDelisted) return
    const price = Number(ctx.midPx ?? ctx.markPx)
    const prev = Number(ctx.prevDayPx)
    if (!(price > 0)) return
    markets.push({
      symbol: asset.name,
      price,
      change24h: prev > 0 ? (price - prev) / prev : null,
      volume24hUsd: Number(ctx.dayNtlVlm),
      fundingHourly: Number(ctx.funding),
      openInterestUsd: Number(ctx.openInterest) * Number(ctx.oraclePx),
      maxLeverage: asset.maxLeverage,
      onlyIsolated: asset.onlyIsolated === true,
      spark: null,
    })
  })
  return markets.sort((a, b) => b.volume24hUsd - a.volume24hUsd)
}

/** Fill the sparklines of the busiest coins in the background, a few reads at a time. */
function warmSparks(mode: Mode, symbols: string[]): void {
  const due = symbols.filter((s) => {
    const held = sparks[mode].get(s)
    return !loading[mode].has(s) && (!held || Date.now() - held.at > SPARK_MS)
  })
  if (due.length === 0) return
  for (const s of due) loading[mode].add(s)
  const queue = [...due]
  const worker = async () => {
    for (let symbol = queue.shift(); symbol; symbol = queue.shift()) {
      try {
        const end = Date.now()
        const candles = await info[mode].candleSnapshot({
          coin: symbol,
          interval: '1h',
          startTime: end - SPARK_HOURS * 3_600_000,
          endTime: end,
        })
        sparks[mode].set(symbol, { at: Date.now(), points: candles.map((c) => Number(c.c)) })
      } catch {
        // A missing sparkline just isn't drawn; the next visit tries again.
      } finally {
        loading[mode].delete(symbol)
      }
    }
  }
  void Promise.all(Array.from({ length: SPARK_CONCURRENCY }, worker))
}

/**
 * The list alone (prices, funding), from the same shared read: shortcuts check
 * funding and Testnet prices with it, without the sparklines' candle reads.
 */
export async function perpList(mode: Mode): Promise<PerpMarket[]> {
  const held = lists[mode]
  if (!held || Date.now() - held.at > LIST_MS) {
    const read = readList(mode)
    lists[mode] = { at: Date.now(), read }
    read.catch(() => {
      if (lists[mode]?.read === read) lists[mode] = undefined
    })
  }
  return (lists[mode] as ListCache).read
}

/** Every listed perp on this network, busiest first, with sparklines where they're ready. */
export async function perpMarkets(mode: Mode): Promise<PerpMarket[]> {
  const markets = await perpList(mode)
  warmSparks(
    mode,
    markets.slice(0, SPARK_COINS).map((m) => m.symbol),
  )
  return markets.map((m) => ({ ...m, spark: sparks[mode].get(m.symbol)?.points ?? null }))
}
