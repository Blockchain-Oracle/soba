import type { DoKind, ShortcutDo, ShortcutWhen, WhenKind } from '@soba/core'
import {
  Activity,
  ArrowLeftRight,
  ArrowRightLeft,
  Bell,
  CheckCheck,
  CircleDollarSign,
  Layers,
  type LucideIcon,
  Mic,
  OctagonMinus,
  Percent,
  PlusCircle,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Target,
  Ticket,
  TrendingUp,
  Wallet,
  XCircle,
  Zap,
} from 'lucide-react'

/**
 * The editor's words and pictures for each condition and action, and the
 * values a fresh choice starts from (the shared model in @soba/core checks them).
 */

export const WHEN_LABEL: Record<WhenKind, string> = {
  liq: 'Liquidation gets close',
  roi: 'ROI crosses a line',
  pnl: 'PnL crosses a line',
  funding: 'Funding costs too much',
  filled: 'An order fills',
  price: 'A coin’s price crosses a line',
  move: 'A sudden move',
  odds: 'A bet’s odds',
  balance: 'An app’s balance',
  phrase: 'I say a phrase',
}

export const WHEN_ICON: Record<WhenKind, LucideIcon> = {
  liq: ShieldAlert,
  roi: Percent,
  pnl: CircleDollarSign,
  funding: Zap,
  filled: CheckCheck,
  price: TrendingUp,
  move: Activity,
  odds: Ticket,
  balance: Wallet,
  phrase: Mic,
}

export const DO_LABEL: Record<DoKind, string> = {
  notify: 'Notify me',
  close: 'Close part',
  stopToEntry: 'Stop to entry',
  stop: 'Set a stop',
  target: 'Set a target',
  margin: 'Add margin',
  cancel: 'Cancel the rest',
  swap: 'Buy or sell spot',
  move: 'Move money',
  sellBet: 'Sell the bet',
  buyBet: 'Buy more of it',
  bulk: 'All positions',
}

export const DO_ICON: Record<DoKind, LucideIcon> = {
  notify: Bell,
  close: Scissors,
  stopToEntry: ShieldCheck,
  stop: OctagonMinus,
  target: Target,
  margin: PlusCircle,
  cancel: XCircle,
  swap: ArrowLeftRight,
  move: ArrowRightLeft,
  sellBet: Ticket,
  buyBet: Ticket,
  bulk: Layers,
}

/** A fresh condition of this kind, from sensible values (a price line starts at the coin's price). */
export function whenDefault(k: WhenKind, price?: number): ShortcutWhen {
  switch (k) {
    case 'liq':
      return { k, below: 5 }
    case 'roi':
      return { k, op: 'above', pct: 30 }
    case 'pnl':
      return { k, op: 'above', usd: 100 }
    case 'funding':
      return { k, aprPct: 50 }
    case 'filled':
      return { k }
    case 'price':
      return { k, coin: 'ETH', op: 'above', value: price ? roundNice(price) : 2000 }
    case 'move':
      return { k, pct: 3, minutes: 15, dir: 'either' }
    case 'odds':
      return { k, op: 'above', cents: 90 }
    case 'balance':
      return { k, op: 'below', usd: 100 }
    case 'phrase':
      return { k, text: 'protect all' }
  }
}

export function doDefault(k: DoKind): ShortcutDo {
  switch (k) {
    case 'notify':
      return { k }
    case 'close':
      return { k, pct: 50 }
    case 'stopToEntry':
      return { k }
    case 'stop':
      return { k, pct: 5 }
    case 'target':
      return { k, pct: 10 }
    case 'margin':
      return { k, usd: 50 }
    case 'cancel':
      return { k }
    case 'swap':
      return { k, side: 'buy', usd: 100 }
    case 'move':
      return { k, to: 'perps', usd: 100 }
    case 'sellBet':
      return { k, pct: 100 }
    case 'buyBet':
      return { k, usd: 10 }
    case 'bulk':
      return { k, which: 'protect' }
  }
}

/** A round line near a price ($3,047 → $3,050). */
function roundNice(price: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(price)) - 2)
  return Math.round(price / step) * step
}

/** "every time (5 min apart)", "once". */
export function repeatWords(repeat: boolean, cooldownMin: number): string {
  if (!repeat) return 'Once'
  const gap = cooldownMin % 60 === 0 ? `${cooldownMin / 60} h` : `${cooldownMin} min`
  return `Every time · ${gap} apart`
}
