import { type CardChart, LENS, type Mode, type Position, type PredictionPosition } from '@soba/core'
import { info } from '../venues/hyperliquid/clients'

/**
 * Charts for the lens's Detail (Lens 2.0 pictures, plan §R5.4), read on the
 * server and carried on the card as numbers, so the glasses and the website
 * draw the same picture.
 *
 *  - A position: its coin's last hour in 1-minute closes, from Hyperliquid:
 *    its own network for Hyperliquid positions, Mainnet's deep perp market as
 *    the reference price for exchange positions.
 *  - A bet: its outcome's last day of prices from Polymarket's public CLOB.
 *
 * Reads are cached per coin and shared by everyone; a coin is read at most
 * once a minute, and only for the most urgent positions.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const POLYMARKET_CLOB = 'https://clob.polymarket.com'

interface CoinHistory {
  at: number
  /** 1-minute closes over the last hour, oldest first. */
  closes: number[]
}

const coins = new Map<string, CoinHistory>()
const bets = new Map<string, { at: number; prices: number[] }>()
const loading = new Set<string>()

/** Hyperliquid positions read their own network; everything else reads Mainnet as the market price. */
function sourceOf(p: Position): { mode: Mode; coin: string } {
  return p.venue === 'hyperliquid' ? { mode: p.mode, coin: p.instrument } : { mode: 'live', coin: p.symbol }
}

const keyOf = (s: { mode: Mode; coin: string }) => `${s.mode}:${s.coin}`

async function readCoin(mode: Mode, coin: string): Promise<CoinHistory> {
  const end = Date.now()
  const rows = await info[mode].candleSnapshot({ coin, interval: '1m', startTime: end - HOUR, endTime: end })
  return { at: end, closes: rows.map((k) => Number(k.c)).filter((c) => c > 0) }
}

/**
 * Read the history of the first positions' coins (the deck's urgency order) in the background; `onReady`
 * runs when something new arrived (the deck is pushed again with its charts).
 */
export function warmPositionCharts(positions: Position[], onReady: () => void): void {
  const due = new Map<string, { mode: Mode; coin: string }>()
  for (const p of positions.slice(0, LENS.chartPositions)) {
    const source = sourceOf(p)
    const key = keyOf(source)
    const held = coins.get(key)
    if (!loading.has(key) && (!held || Date.now() - held.at > LENS.chartTtlMs)) due.set(key, source)
  }
  for (const [key, { mode, coin }] of due) {
    loading.add(key)
    readCoin(mode, coin)
      .then((history) => {
        coins.set(key, history)
        onReady()
      })
      .catch(() => {
        // No chart this time; the card keeps its text and the next push tries again.
      })
      .finally(() => loading.delete(key))
  }
}

/** Bets' day of prices, in the background (Polymarket's public price history). */
export function warmBetCharts(predictions: PredictionPosition[], onReady: () => void): void {
  for (const p of predictions.slice(0, LENS.chartPositions)) {
    const key = p.tokenId
    const held = bets.get(key)
    if (loading.has(key) || (held && Date.now() - held.at < LENS.betChartTtlMs)) continue
    loading.add(key)
    fetch(`${POLYMARKET_CLOB}/prices-history?market=${encodeURIComponent(key)}&interval=1d&fidelity=60`, {
      signal: AbortSignal.timeout(10_000),
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ history?: { t: number; p: number }[] }>) : null))
      .then((data) => {
        const prices = (data?.history ?? []).map((h) => h.p).filter((v) => Number.isFinite(v))
        if (prices.length >= 2) {
          bets.set(key, { at: Date.now(), prices })
          onReady()
        }
      })
      .catch(() => {})
      .finally(() => loading.delete(key))
  }
}

/**
 * Roughly how long until liquidation at the last quarter hour's pace, only
 * when the price is clearly heading there (a clean straight-line fit) and it's
 * within two hours. "~4 min", "~25 min"; otherwise nothing.
 */
export function liquidationEta(
  closes: number[],
  side: Position['side'],
  mark: number,
  liquidation: number | null,
): string | null {
  if (liquidation === null || closes.length < 10) return null
  const ys = closes.slice(-15)
  const n = ys.length
  const mx = (n - 1) / 2
  const my = ys.reduce((a, b) => a + b, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  ys.forEach((y, x) => {
    sxy += (x - mx) * (y - my)
    sxx += (x - mx) ** 2
    syy += (y - my) ** 2
  })
  if (sxx === 0 || syy === 0) return null
  const slope = sxy / sxx // price per minute
  const r2 = (sxy * sxy) / (sxx * syy)
  // A long is hurt by falling prices, a short by rising ones.
  const towards = side === 'long' ? -slope : slope
  if (r2 < 0.5 || towards <= 0) return null
  const minutes = Math.abs(mark - liquidation) / towards
  if (minutes > 120) return null
  const rounded = minutes < 10 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5
  return `~${rounded} min`
}

/** A position's chart, when its coin's history is in. */
export function positionChart(p: Position): CardChart | undefined {
  const history = coins.get(keyOf(sourceOf(p)))
  if (!history || history.closes.length < 2) return undefined
  const closes = history.closes.slice(-60)
  const levels: CardChart['levels'] = [{ label: 'entry', price: p.entryPrice }]
  if (p.stopPrice !== null) levels.push({ label: 'stop', price: p.stopPrice })
  if (p.takeProfitPrice !== null) levels.push({ label: 'target', price: p.takeProfitPrice })
  if (p.liquidationPrice !== null) levels.push({ label: 'liq', price: p.liquidationPrice })
  const liq = p.liquidationDistancePct
  const eta = liquidationEta(closes, p.side, p.markPrice, p.liquidationPrice)
  const caption =
    liq === null
      ? undefined
      : liq >= 100
        ? 'liq far away'
        : `liq ${liq.toFixed(0)}% away${eta ? ` · ${eta}` : ''}`
  return {
    closes,
    levels,
    span: '1h',
    caption,
    unit: 'usd',
  }
}

/** A bet's chart (its outcome's price over the last day), when it's in. */
export function predictionChart(p: PredictionPosition): CardChart | undefined {
  const held = bets.get(p.tokenId)
  if (!held) return undefined
  return {
    closes: held.prices.slice(-48),
    levels: [{ label: 'avg', price: p.avgPrice }],
    span: '24h',
    caption: `${p.outcome} ${Math.round(p.price * 100)}c`,
    unit: 'cents',
  }
}
