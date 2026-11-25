import type { Mode } from '@soba/core'
import { info } from './clients'

/** Spot marks move slowly enough for balances; one read serves every account for a minute. */
const CACHE_MS = 60_000
/** Spot pairs are priced in this token (USDC). */
const QUOTE_TOKEN = 0

const cache: Partial<Record<Mode, { at: number; prices: Promise<Map<string, number>> }>> = {}

/**
 * Each spot token's price in USD, from its pair against USDC. Prices are keyed
 * by pair name in the asset contexts ("@107"), not by position in the list.
 */
export function spotPrices(mode: Mode): Promise<Map<string, number>> {
  const hit = cache[mode]
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.prices
  const prices = info[mode].spotMetaAndAssetCtxs().then(([meta, ctxs]) => {
    const markByPair = new Map(ctxs.map((c) => [c.coin, Number(c.markPx)]))
    const tokenName = new Map(meta.tokens.map((t) => [t.index, t.name]))
    const out = new Map<string, number>()
    for (const pair of meta.universe) {
      const [base, quote] = pair.tokens
      const name = tokenName.get(base)
      const mark = markByPair.get(pair.name)
      if (quote === QUOTE_TOKEN && name && mark && Number.isFinite(mark) && !out.has(name))
        out.set(name, mark)
    }
    return out
  })
  prices.catch(() => delete cache[mode])
  cache[mode] = { at: Date.now(), prices }
  return prices
}
