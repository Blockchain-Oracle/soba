import { type Card, FRESHNESS, GLYPH, VENUES } from '@soba/core'
import type { AccountSnapshot } from '../venues/types'
import { formatUsd, signedUsd } from './numbers'

export interface WalletSendOption {
  actionId: string
  label: string
  readBack: string[]
}

/** "12.5 TON" / "40 USDC": short amounts for one lens line. */
function amount(value: number): string {
  if (value >= 1_000) return Math.round(value).toLocaleString('en-US')
  return String(Number(value.toPrecision(4)))
}

/**
 * A wallet on the glasses: what it holds, and one send per saved contact (the
 * contact's preset). A send waiting for approval in the wallet app says so.
 */
export function walletCard(
  s: AccountSnapshot,
  input: { sends: WalletSendOption[]; pending: string | null },
): Card {
  const holdings = s.holdings ?? []
  const body: Card['body'] = []
  // Profit and loss where Nansen knows what the coins cost (EVM mainnets).
  const priced = holdings.filter((h) => h.pnlUsd !== undefined)
  const pnl = priced.reduce((sum, h) => sum + (h.pnlUsd ?? 0), 0)
  body.push({
    text: `${formatUsd(s.accountValueUsd ?? 0)} in this wallet${priced.length ? ` ${GLYPH.dot} ${signedUsd(pnl)}` : ''}`,
    tone: 'bright',
  })
  if (holdings.length) {
    const top = holdings
      .slice(0, 2)
      .map((h) => `${amount(h.amount)} ${h.asset}${h.network && holdings.length > 1 ? ` ${h.network}` : ''}`)
    body.push({ text: top.join(` ${GLYPH.dot} `), tone: 'normal' })
  } else {
    body.push({ text: 'Empty for now', tone: 'normal' })
  }
  if (input.pending) body.push({ text: `Waiting: ${input.pending}`, tone: 'dim' })
  else if (input.sends.length === 0) body.push({ text: 'Add contacts on the website to send', tone: 'dim' })

  return {
    id: `wallet:${s.connectionId}`,
    kind: 'wallet',
    title: VENUES[s.venue].name,
    mode: s.mode,
    asOf: s.asOf,
    staleAfterMs: FRESHNESS.polledStaleAfterMs,
    body,
    hint: input.sends.length ? 'tap to send' : undefined,
    actions: input.sends.slice(0, 8).map((send) => ({
      id: send.actionId,
      label: send.label,
      confirm: send.readBack.map((text, i) => ({
        text,
        tone: i === 0 ? 'bright' : i === 1 ? 'normal' : 'dim',
      })),
    })),
  }
}
