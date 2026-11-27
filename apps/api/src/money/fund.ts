import { type CardAction, formatUsd, GLYPH } from '@soba/core'

/**
 * Getting money to where an app trades, as actions a surface can review and
 * send (`36-money-readiness.md` §6): the app's own practice top-up (Bybit and
 * OKX Demo Trading) and a move from Funding to trading (Bybit, OKX Real). A
 * deposit is the user's own send; Sōba only shows its address and watches.
 */
export type FundAction =
  | { connectionId: string; kind: 'topup' }
  | { connectionId: string; kind: 'funding'; coin: string; amountUsd: number }

export function encodeFund(action: FundAction): string {
  return action.kind === 'topup'
    ? `fund|${action.connectionId}|topup`
    : `fund|${action.connectionId}|funding|${action.coin}|${action.amountUsd}`
}

export function decodeFund(id: string): FundAction | null {
  const parts = id.split('|')
  if (parts[0] !== 'fund' || !parts[1]) return null
  if (parts.length === 3 && parts[2] === 'topup') return { connectionId: parts[1], kind: 'topup' }
  if (parts.length !== 5 || parts[2] !== 'funding') return null
  const coin = parts[3] ?? ''
  const amountUsd = Number(parts[4])
  if (!/^[A-Z]{2,10}$/.test(coin) || !(amountUsd > 0) || Math.round(amountUsd * 100) !== amountUsd * 100)
    return null
  return { connectionId: parts[1], kind: 'funding', coin, amountUsd }
}

/** The review, said the same on every surface. */
export function fundWords(
  action: FundAction,
  ctx: { app: string; topUpUsd?: number; limit?: string },
): Pick<CardAction, 'label' | 'confirm' | 'verb' | 'target'> {
  if (action.kind === 'topup') {
    const usd = (ctx.topUpUsd ?? 0).toLocaleString('en-US')
    return {
      label: 'Get practice money',
      verb: 'add',
      target: 'practice',
      confirm: [
        { text: `Add ${usd} practice USDT`, tone: 'bright' },
        { text: `${ctx.app} Demo ${GLYPH.dot} Practice ${GLYPH.dot} not real money`, tone: 'normal' },
        ...(ctx.limit ? [{ text: ctx.limit, tone: 'dim' as const }] : []),
      ],
    }
  }
  const usd = formatUsd(action.amountUsd)
  return {
    label: `Move ${usd} to trading`,
    verb: 'move',
    target: action.coin,
    confirm: [
      { text: `Move ${usd} ${action.coin} to trading`, tone: 'bright' },
      { text: `From Funding ${GLYPH.dot} ${ctx.app} ${GLYPH.dot} Real`, tone: 'normal' },
      { text: 'Stays in your account', tone: 'dim' },
    ],
  }
}
