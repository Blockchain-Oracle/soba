import { type Card, type CardAction, type CardLine, type EarnProduct, GLYPH, VENUES } from '@soba/core'
import type { EarnOrder } from '../venues/types'
import { formatQty, formatUsd } from './numbers'

/**
 * Earn in words (plan R4-6): the read-back of a deposit or withdrawal, and
 * the lens's "Earning" card. Rates are yearly; the terms say how money gets out.
 */

/** "4.7%", "<0.1%", or null when the app gives no rate. */
export function apyText(apy: number | null): string | null {
  if (apy === null || !Number.isFinite(apy)) return null
  const pct = apy * 100
  return pct > 0 && pct < 0.1 ? '<0.1%' : `${pct.toFixed(pct >= 10 ? 1 : 2).replace(/\.?0+$/, '')}%`
}

const verbs: Record<EarnProduct['kind'], { in: string; out: string; into: string }> = {
  stake: { in: 'Stake', out: 'Unstake', into: 'with' },
  vault: { in: 'Put', out: 'Take', into: 'in' },
  lend: { in: 'Supply', out: 'Withdraw', into: 'to' },
  savings: { in: 'Put', out: 'Take', into: 'in' },
}

/** "Put 100 USDC in HLP", "Unstake 12 TON from Tonstakers": what the move does, in one line. */
export function earnLabel(order: Pick<EarnOrder, 'product' | 'action' | 'amount' | 'all'>): string {
  const { product, action } = order
  if (action === 'faucet')
    return `Get ${formatQty(order.amount)} test ${product.asset} from ${product.name}’s faucet`
  const v = verbs[product.kind]
  const amount = order.all ? `all ${product.asset}` : `${formatQty(order.amount)} ${product.asset}`
  if (action === 'deposit') return `${v.in} ${amount} ${v.into} ${product.name}`
  return product.kind === 'stake'
    ? `${v.out} ${amount} from ${product.name}`
    : `${v.out} ${amount} out of ${product.name}`
}

/** The read-back: what moves, what it earns, how it gets out, and where. */
export function earnWords(
  order: EarnOrder,
  account: string,
  valueUsd: number | null,
): Pick<CardAction, 'label' | 'confirm' | 'verb' | 'summary'> {
  const { product, action } = order
  const label = earnLabel(order)
  const rate = apyText(product.apy)
  const lines: CardLine[] = [
    {
      text: `${label}${valueUsd !== null && !['USDC', 'USDT'].includes(product.asset) ? ` ${GLYPH.dot} ~${formatUsd(valueUsd)}` : ''}`.slice(
        0,
        60,
      ),
      tone: 'bright',
    },
    action === 'faucet'
      ? { text: 'Free test coins, only on this testnet', tone: 'normal' }
      : action === 'deposit'
        ? { text: rate ? `Earns about ${rate} a year` : 'Earns what the app pays', tone: 'normal' }
        : {
            text: product.position?.pending
              ? 'Joins the coins already on their way out'
              : 'Stops earning on this part',
            tone: 'normal',
          },
    { text: product.terms.slice(0, 60), tone: 'normal' },
    { text: `${account}${product.network ? ` ${GLYPH.dot} ${product.network}` : ''}`, tone: 'dim' },
  ]
  return {
    label: label.slice(0, 48),
    summary: label.slice(0, 60),
    verb: action === 'withdraw' ? 'withdraw' : action === 'faucet' ? 'get' : 'earn',
    confirm: lines,
  }
}

/** The lens's Earning card: what each app is earning now, largest first (read-only; changes happen on the website). */
export function earningCard(products: EarnProduct[], now = Date.now()): Card | null {
  const earning = products
    .filter((p) => p.position && p.position.valueUsd > 0.5)
    .sort((a, b) => (b.position?.valueUsd ?? 0) - (a.position?.valueUsd ?? 0))
  if (!earning.length) return null
  const total = earning.reduce((sum, p) => sum + (p.position?.valueUsd ?? 0), 0)
  const yearly = earning.reduce((sum, p) => sum + (p.position?.valueUsd ?? 0) * (p.apy ?? 0), 0)
  return {
    id: 'earn',
    kind: 'account',
    title: 'Earning',
    asOf: now,
    body: [
      { text: `${formatUsd(total)} earning ${GLYPH.dot} ~${formatUsd(yearly)} a year`, tone: 'bright' },
      ...earning.slice(0, 3).map((p): CardLine => {
        const rate = apyText(p.apy)
        return {
          text: `${p.name} ${formatQty(p.position!.amount)} ${p.asset}${rate ? ` ${GLYPH.dot} ${rate}` : ''}`.slice(
            0,
            40,
          ),
          tone: 'normal',
        }
      }),
    ],
    actions: [],
  }
}

/** Where an Earn product runs, as the lens and website name it: "HLP vault · Hyperliquid". */
export function earnWhere(product: EarnProduct): string {
  return `${product.name} ${GLYPH.dot} ${VENUES[product.venue].name}`
}
