import type { BetEvent, BetMarket, BetOutcome } from '@soba/core'

/** "62%", "<1%", ">99%": an outcome's chance from its price. */
export function chance(price: number): string {
  if (!Number.isFinite(price)) return '—'
  if (price > 0 && price < 0.005) return '<1%'
  if (price < 1 && price > 0.995) return '>99%'
  return `${Math.round(price * 100)}%`
}

/** "62¢", "97.5¢", "0.3¢": a share's price, with the tenth Polymarket's fine-step markets use. */
export function cents(price: number): string {
  // Never "100¢" or "0¢" for a price still trading: 99.9¢ and 0.1¢ at the ends.
  const tenths = Math.min(99.9, Math.max(0.1, Math.round(price * 1000) / 10))
  return `${Number.isInteger(tenths) ? tenths : tenths.toFixed(1)}¢`
}

/** "Ends 10 Dec", "Ends in 5 h", "Live", "Awaiting result": when an event or market stops trading. */
export function endsLabel(
  endsAt: number | null,
  /** Still taking bets: past its end date, a game is live, not over. */
  open = true,
  now = Date.now(),
): string | null {
  if (endsAt === null) return null
  const left = endsAt - now
  if (left <= 0) return open ? 'Live' : 'Awaiting result'
  if (left < 60 * 60_000) return `Ends in ${Math.max(1, Math.round(left / 60_000))} min`
  if (left < 24 * 60 * 60_000) return `Ends in ${Math.round(left / (60 * 60_000))} h`
  return `Ends ${new Date(endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: left > 300 * 86_400_000 ? 'numeric' : undefined })}`
}

/** A market's name inside its event: the short label when there are several ("25 bps cut"). */
export function marketName(event: BetEvent, market: BetMarket): string {
  return event.markets.length > 1 && market.label ? market.label : market.question
}

/** What to show as an outcome's buy price: the best ask, or its odds when the book is empty. */
export function buyPrice(outcome: BetOutcome): number {
  return outcome.buy ?? outcome.price
}

/** Yes/No markets read as a chance of Yes; others (two teams) show both sides by name. */
export function isYesNo(market: BetMarket): boolean {
  const [a, b] = market.outcomes
  return market.outcomes.length === 2 && a?.name === 'Yes' && b?.name === 'No'
}
