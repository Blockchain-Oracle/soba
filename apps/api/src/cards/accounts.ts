import { type Card, GLYPH, VENUES } from '@soba/core'
import type { AccountSnapshot } from '../venues/types'
import { formatUsd, signedUsd } from './numbers'

/**
 * One card per connected account: what it's worth and what's free. Exchanges
 * show equity; spot-only accounts (Coinbase) show the total and the biggest
 * holdings. Shown after the position cards, which matter more mid-session.
 */
export function accountCard(s: AccountSnapshot): Card | null {
  const body: Card['body'] = []
  const holdings = s.holdings ?? []

  if (holdings.length > 0 || (s.positions.length === 0 && s.venue === 'coinbase')) {
    if (s.accountValueUsd === null) return null
    body.push({ text: `${formatUsd(s.accountValueUsd)} total`, tone: 'bright' })
    const top = holdings.slice(0, 2).map((h) => `${h.asset} ${formatUsd(h.valueUsd)}`)
    if (top.length) body.push({ text: top.join(` ${GLYPH.dot} `), tone: 'normal' })
    const rest = holdings.slice(2)
    if (rest.length === 1)
      body.push({ text: `${rest[0]!.asset} ${formatUsd(rest[0]!.valueUsd)}`, tone: 'dim' })
    else if (rest.length > 1) body.push({ text: `+${rest.length} more holdings`, tone: 'dim' })
  } else {
    if (s.accountValueUsd === null) return null
    body.push({ text: `${formatUsd(s.accountValueUsd)} equity`, tone: 'bright' })
    if (s.freeUsd !== null && s.freeUsd !== undefined) {
      body.push({ text: `${formatUsd(s.freeUsd)} free to trade`, tone: 'normal' })
    }
    const pnl = s.positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0)
    body.push({
      text:
        s.positions.length === 0
          ? 'No open positions'
          : `${s.positions.length} open ${GLYPH.dot} ${signedUsd(pnl)}`,
      tone: 'dim',
    })
  }

  return {
    id: `acct:${s.connectionId}`,
    kind: 'account',
    title: VENUES[s.venue].name,
    mode: s.mode,
    asOf: s.asOf,
    body,
    actions: [],
  }
}
