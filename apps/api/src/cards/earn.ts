import { type Card, type CardAction, type CardLine, type EarnProduct, GLYPH } from '@soba/core'
import type { EarnOrder } from '../venues/types'
import { formatQty, formatUsd } from './numbers'

/**
 * Earn in words (plan R4-6): the read-back of a deposit or withdrawal, and
 * the lens's "Earning" card. Rates are yearly; the terms say how money gets out.
 */

/** "4.7%", "<0.1%", or null when the app gives no rate. */
function apyText(apy: number | null): string | null {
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

/** How much of what's free (in) or what's in (out) a lens Earn move takes; the swipe goes between them. */
export const EARN_PARTS = [25, 50, 100] as const

/** A lens Earn move: `earn|<connection>|<product key>|<deposit|withdraw>|<part %>`. */
export function encodeEarnLens(
  connectionId: string,
  key: string,
  action: 'deposit' | 'withdraw',
  part: number,
): string {
  return `earn|${connectionId}|${encodeURIComponent(key)}|${action}|${part}`
}

export function decodeEarnLens(
  id: string,
): { connectionId: string; key: string; action: 'deposit' | 'withdraw'; part: number } | null {
  const parts = id.split('|')
  if (parts.length !== 5 || parts[0] !== 'earn') return null
  const [, connectionId, key, action, raw] = parts as [string, string, string, string, string]
  const part = Number(raw)
  if (!connectionId || !key || (action !== 'deposit' && action !== 'withdraw')) return null
  if (!EARN_PARTS.some((p) => p === part)) return null
  return { connectionId, key: decodeURIComponent(key), action, part }
}

/**
 * The lens's Earning card: what each app is earning now, largest first, and
 * the moves Sōba can make from here (put more in, take some out). Null when
 * nothing earns and nothing can be put in.
 */
export function earningCard(
  products: EarnProduct[],
  now = Date.now(),
  actions: CardAction[] = [],
): Card | null {
  const earning = products
    .filter((p) => p.position && p.position.valueUsd > 0.5)
    .sort((a, b) => (b.position?.valueUsd ?? 0) - (a.position?.valueUsd ?? 0))
  if (!earning.length && !actions.length) return null
  const total = earning.reduce((sum, p) => sum + (p.position?.valueUsd ?? 0), 0)
  const yearly = earning.reduce((sum, p) => sum + (p.position?.valueUsd ?? 0) * (p.apy ?? 0), 0)
  return {
    id: 'earn',
    kind: 'account',
    title: 'Earning',
    asOf: now,
    body: [
      {
        text: earning.length
          ? `${formatUsd(total)} earning ${GLYPH.dot} ~${formatUsd(yearly)} a year`
          : 'Nothing earning yet',
        tone: 'bright',
      },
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
    actions,
  }
}
