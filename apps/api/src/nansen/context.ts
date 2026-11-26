import { type Card, NANSEN } from '@soba/core'
import { compactUsd, signedPct } from '@soba/glass-format'
import { nansenAvailable, nansenCached, nansenRead } from './client'

/**
 * A coin's last 24 hours, from Nansen, for a market card next to the user's
 * position and for the website and voice:
 * - Hyperliquid's market for the coin (Nansen perp screener): buy vs sell
 *   volume, traders, funding and open interest.
 * - On-chain money for coins native to a chain Nansen traces (flow
 *   intelligence): net flow into exchanges, and whales' net buying.
 * Both are "allowed with attribution" in Nansen's redistribution guide; the
 * website's footer carries that credit (an accepted form), not the lens.
 * Smart Money figures are never read or shown (the guide restricts them).
 */

export interface CoinContext {
  symbol: string
  perp: {
    volumeUsd: number
    /** Buy minus sell volume: positive when buyers led. */
    pressureUsd: number
    traders: number
    fundingAnnual: number
    openInterestUsd: number
    /** Price change over the window, as a fraction. */
    priceChange: number | null
  } | null
  flow: {
    /** Net USD into exchanges (positive: more sent to exchanges than taken out). */
    exchangeNetUsd: number | null
    /** Whales' net USD (positive: whales added). */
    whaleNetUsd: number | null
  } | null
  /** When Nansen was asked (the older of the two reads). */
  asOf: number
}

/** Native coins Nansen traces on their own chain (docs: Native Tokens placeholders). */
const EVM_NATIVE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const NATIVE: Record<string, { chain: string; token: string }> = {
  ETH: { chain: 'ethereum', token: EVM_NATIVE },
  BNB: { chain: 'bnb', token: EVM_NATIVE },
  POL: { chain: 'polygon', token: EVM_NATIVE },
  AVAX: { chain: 'avalanche', token: EVM_NATIVE },
  HYPE: { chain: 'hyperevm', token: EVM_NATIVE },
  SOL: { chain: 'solana', token: 'So11111111111111111111111111111111111111112' },
  SUI: {
    chain: 'sui',
    token: '0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI',
  },
  TRX: { chain: 'tron', token: 'TXka46PPwttNPWfFDPtt3GUodbPThyufaV' },
  NEAR: { chain: 'near', token: 'native-token.near' },
}

interface PerpRow {
  token_symbol: string
  volume: number
  buy_sell_pressure: number
  trader_count: number
  funding_rate_annualized: number
  open_interest: number
  price_change?: number | null
}
interface FlowRow {
  exchange_net_flow_usd: number | null
  whale_net_flow_usd: number | null
}

const perpKey = (symbol: string) => `ctx:perp:${symbol}`
const flowKey = (symbol: string) => `ctx:flow:${symbol}`

function utcDay(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10)
}

type Read<T> = { value: T; at: number } | null

function fromParts(
  symbol: string,
  perps: Read<{ data: PerpRow[] }>,
  flows: Read<{ data: FlowRow[] }>,
): CoinContext | null {
  const p = perps?.value.data.find((row) => row.token_symbol === symbol)
  const f = flows?.value.data[0]
  if (!p && !f) return null
  return {
    asOf: Math.min(
      p && perps ? perps.at : Number.POSITIVE_INFINITY,
      f && flows ? flows.at : Number.POSITIVE_INFINITY,
    ),
    symbol,
    perp: p
      ? {
          volumeUsd: p.volume,
          pressureUsd: p.buy_sell_pressure,
          traders: p.trader_count,
          fundingAnnual: p.funding_rate_annualized,
          openInterestUsd: p.open_interest,
          priceChange: p.price_change ?? null,
        }
      : null,
    flow: f ? { exchangeNetUsd: f.exchange_net_flow_usd, whaleNetUsd: f.whale_net_flow_usd } : null,
  }
}

/** Read (or reuse) a coin's context. Null when Nansen has nothing on it, or can't be asked. */
export async function coinContext(symbol: string): Promise<CoinContext | null> {
  const native = NATIVE[symbol]
  const [perps, flows] = await Promise.all([
    nansenRead<{ data: PerpRow[] }>(perpKey(symbol), NANSEN.contextTtlMs, '/perp-screener', {
      date: { from: utcDay(-1), to: utcDay(0) },
      filters: { token_symbol: symbol },
      pagination: { page: 1, per_page: 5 },
    }),
    native
      ? nansenRead<{ data: FlowRow[] }>(flowKey(symbol), NANSEN.contextTtlMs, '/tgm/flow-intelligence', {
          chain: native.chain,
          token_address: native.token,
          timeframe: '1d',
        })
      : Promise.resolve(null),
  ])
  if (!perps.ok && !flows?.ok) return null
  // The reads are cached now, with the time they were made.
  return cachedContext(symbol)
}

/** When each coin was last asked for, so a coin Nansen doesn't know isn't asked every push. */
const asked = new Map<string, number>()

/**
 * Ask Nansen about coins not read yet, each at most once per window, in the
 * background; `onReady` runs whenever one arrives (to push a fresh deck).
 */
export function warmContext(symbols: string[], onReady: () => void): void {
  if (!nansenAvailable()) return
  for (const symbol of symbols) {
    if (cachedContext(symbol)) continue
    const last = asked.get(symbol)
    if (last && Date.now() - last < NANSEN.contextTtlMs) continue
    asked.set(symbol, Date.now())
    void coinContext(symbol).then((context) => {
      if (context) onReady()
    })
  }
}

/** The context already read, without spending a credit (for building cards). */
export function cachedContext(symbol: string): CoinContext | null {
  return fromParts(symbol, nansenCached(perpKey(symbol)), nansenCached(flowKey(symbol)))
}

function count(n: number): string {
  return n >= 1_000 ? `${Number((n / 1_000).toFixed(1))}K` : String(n)
}

/** Up to four lens lines, most telling first. */
export function contextLines(c: CoinContext): Card['body'] {
  const lines: Card['body'] = []
  if (c.perp) {
    const { pressureUsd, traders, fundingAnnual, openInterestUsd } = c.perp
    lines.push({
      text: `${pressureUsd >= 0 ? 'Buys > sells' : 'Sells > buys'} ${compactUsd(pressureUsd)} · ${count(traders)} traders`,
      tone: 'bright',
    })
    lines.push({
      text: `Open interest ${compactUsd(openInterestUsd)} · funding ${fundingAnnual >= 0 ? '+' : '-'}${Math.abs(fundingAnnual * 100).toFixed(1)}%/yr`,
      tone: 'normal',
    })
  }
  if (c.flow) {
    const parts: string[] = []
    const { exchangeNetUsd: ex, whaleNetUsd: wh } = c.flow
    if (ex) parts.push(`${compactUsd(ex)} ${ex > 0 ? 'into' : 'out of'} exchanges`)
    if (wh) parts.push(`whales ${wh > 0 ? 'added' : 'cut'} ${compactUsd(wh)}`)
    if (parts.length) lines.push({ text: parts.join(' · '), tone: 'normal' })
  }
  const move = c.perp?.priceChange
  if (move != null) lines.push({ text: `price ${signedPct(move * 100)} in 24h`, tone: 'dim' })
  // At most perp (2) + flow (1) + price (1): always within a card's four lines.
  return lines
}

/** A coin's market context, last in the Watchlist: "Market context · ETH" (its lines cover the last 24 h). */
export function contextCard(c: CoinContext, mode: Card['mode']): Card | null {
  const body = contextLines(c)
  // A card needs a line: nothing moved enough to say (no market, no flows) means no card.
  if (body.length === 0) return null
  return {
    id: `ctx:${c.symbol}`,
    kind: 'market',
    title: `Market context · ${c.symbol}`,
    mode,
    asOf: c.asOf,
    // Read every 20 minutes at most; older than that it says STALE.
    staleAfterMs: NANSEN.contextTtlMs * 2,
    body,
    actions: [],
  }
}
