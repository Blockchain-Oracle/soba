import { type Card, type CardAction, GLYPH, VENUES } from '@soba/core'
import type { AccountSnapshot } from '../venues/types'
import { formatUsd, signedUsd } from './numbers'

/**
 * One card per connected account: what it's worth and what's in it. Shown
 * after the position cards, which matter more mid-session. Three shapes:
 * prediction accounts (bets), spot accounts (holdings) and trading accounts
 * (equity, free margin, open positions).
 */
export function accountCard(s: AccountSnapshot, options: { actions?: CardAction[] } = {}): Card | null {
  if (s.accountValueUsd === null) return null
  const predictions = s.predictions ?? []
  const holdings = s.holdings ?? []
  const body: Card['body'] = []

  if (VENUES[s.venue].kind === 'prediction') {
    const pnl = predictions.reduce((sum, p) => sum + p.pnlUsd, 0)
    const won = predictions.filter((p) => p.redeemable).length
    body.push({ text: `${formatUsd(s.accountValueUsd)} in bets`, tone: 'bright' })
    body.push({
      text: predictions.length
        ? `${predictions.length} bet${predictions.length === 1 ? '' : 's'} ${GLYPH.dot} P/L ${signedUsd(pnl)}`
        : 'No open bets',
      tone: 'normal',
    })
    if (won) body.push({ text: `${won} won, ready to redeem`, tone: 'dim' })
  } else if (s.positions.length === 0 && holdings.length > 0 && VENUES[s.venue].kind !== 'perps') {
    // Spot-only accounts (Coinbase): the total and the biggest holdings.
    body.push({ text: `${formatUsd(s.accountValueUsd)} total`, tone: 'bright' })
    const top = holdings.slice(0, 2).map((h) => `${h.asset} ${formatUsd(h.valueUsd)}`)
    body.push({ text: top.join(` ${GLYPH.dot} `), tone: 'normal' })
    const rest = holdings.slice(2)
    if (rest.length === 1)
      body.push({ text: `${rest[0]!.asset} ${formatUsd(rest[0]!.valueUsd)}`, tone: 'dim' })
    else if (rest.length > 1) body.push({ text: `+${rest.length} more holdings`, tone: 'dim' })
  } else {
    body.push({ text: `${formatUsd(s.accountValueUsd)} equity`, tone: 'bright' })
    if (s.freeUsd !== null && s.freeUsd !== undefined) {
      body.push({ text: `${formatUsd(s.freeUsd)} free to trade`, tone: 'normal' })
    }
    const pnl = s.positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0)
    body.push({
      text:
        s.positions.length === 0
          ? 'No open positions'
          : `${s.positions.length} position${s.positions.length === 1 ? '' : 's'} ${GLYPH.dot} P/L ${signedUsd(pnl)}`,
      tone: 'dim',
    })
    // Orders still waiting (limits, stops, targets, TWAPs): the card offers Cancel on them.
    const waiting = s.orders?.length ?? 0
    if (waiting) body.push({ text: `${waiting} open order${waiting === 1 ? '' : 's'}`, tone: 'dim' })
  }

  return {
    id: `acct:${s.connectionId}`,
    kind: 'account',
    title: VENUES[s.venue].name,
    mode: s.mode,
    asOf: s.asOf,
    body,
    actions: (options.actions ?? []).slice(0, 8),
  }
}
