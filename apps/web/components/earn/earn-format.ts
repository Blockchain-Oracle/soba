import type { EarnAction, EarnProduct } from '@soba/core'

/** "4.7%", "<0.1%", or "—" when the app gives no rate. */
export function apy(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '—'
  const pct = rate * 100
  if (pct > 0 && pct < 0.1) return '<0.1%'
  return `${pct.toFixed(pct >= 10 ? 1 : 2).replace(/\.?0+$/, '')}%`
}

/** What the button says for a move on this product. */
export function actionLabel(product: EarnProduct, action: EarnAction): string {
  if (action === 'faucet') return 'Get test USDC'
  const verbs = {
    stake: ['Stake', 'Unstake'],
    vault: ['Deposit', 'Withdraw'],
    lend: ['Supply', 'Withdraw'],
    savings: ['Deposit', 'Withdraw'],
  } as const
  return verbs[product.kind][action === 'deposit' ? 0 : 1]
}

/** Decimal places an amount box takes for an asset (dollars to the cent, coins finer). */
export function decimalsFor(asset: string): number {
  return ['USDC', 'USDT', 'USD'].includes(asset) ? 2 : 6
}

/** Round down to what can be sent (never more than is there). */
export function floorTo(value: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.floor(value * f) / f
}
