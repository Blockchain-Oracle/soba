import { formatUsd } from './format'

/**
 * Money readiness: is the money where this action
 * spends from, and if not, where it is and the one fix. The server reads the
 * balances; every surface says these same words. Pure: no clocks, no network.
 *
 * ```
 * checking ─► ready ─► over (more than is free: the most that fits)
 *          ├► elsewhere (another wallet of this app: move it)
 *          ├► in-use (all in open trades)
 *          ├► below-min (some, under the app's smallest order)
 *          ├► empty (nothing here)
 *          ├► no-fees (a wallet without its fee coin)
 *          └► unreadable (the login can't read balances)
 * ```
 */

/** One of an app's wallets, as that app names it, and the cash in it. */
export interface AppWallet {
  /** The app's own word: "futures", "spot", "Funding", "trading", "perps". */
  name: string
  /** Cash here in dollars (USDT, USDC, USD, pUSD). */
  usd: number
  /** Its cash coin, for "Move 10,000 USDT to futures". */
  coin: string
}

/** What the server read about one app, for one action. */
export interface MoneyView {
  /** "Binance", or "Hyperliquid …4f2a" with two accounts there. */
  app: string
  world: 'Real' | 'Demo'
  /** When the balance was read (epoch ms); null until it comes in. */
  readAt: number | null
  /** The login can't read balances. */
  unreadable?: boolean
  totalUsd: number | null
  /** The wallet this action spends from (§2), with what's free there. */
  free: AppWallet | null
  /** Cash in the app's other wallets that a move would bring. */
  elsewhere: AppWallet[]
  /** Sōba can move between them; otherwise the move happens at the app. */
  canMove: boolean
  /** Held by open trades: margin, bets, coins. */
  inUseUsd: number
  /** The app's smallest order in dollars, from its market; null when unknown. */
  minUsd: number | null
  /** A wallet's fee coin: what it holds and about what a send needs. */
  fees?: { coin: string; have: number; need: number }
}

export type ReadinessState =
  | 'checking'
  | 'ready'
  | 'over'
  | 'elsewhere'
  | 'in-use'
  | 'below-min'
  | 'empty'
  | 'no-fees'
  | 'unreadable'

/** What the fix does, for each surface to draw as its own control. */
export type MoneyFix =
  /** A move between the app's own wallets, sent in Sōba. */
  | { kind: 'move'; from: string; to: string; usd: number; coin: string }
  /** The same move, done at the app (no API for it): its steps. */
  | { kind: 'at-app'; from: string; to: string }
  /** Add money: the routes this app has in this world. */
  | { kind: 'fund' }
  /** Use the most that fits. */
  | { kind: 'size'; usd: number }

export interface Readiness {
  state: ReadinessState
  /** What this action can spend now (0 when nothing). */
  freeUsd: number
  /** One line, the same on every surface; empty when ready. */
  copy: string
  /** The fix in words ("Move $10,000 to futures"), or null. */
  fixCopy: string | null
  fix: MoneyFix | null
}

/** Under a dollar counts as nothing. */
const DUST_USD = 1

/**
 * Can this action spend `spendUsd` (margin for perps, cash for spot, pUSD for
 * a bet, the coin for a wallet)? With 0, whether the app can do its main job
 * at all (its Home row).
 */
export function readiness(view: MoneyView, spendUsd = 0): Readiness {
  const { app } = view
  const free = Math.max(0, view.free?.usd ?? 0)
  const result = (state: ReadinessState, copy: string, fixCopy: string | null, fix: MoneyFix | null) => ({
    state,
    freeUsd: state === 'checking' || state === 'unreadable' ? 0 : free,
    copy,
    fixCopy,
    fix,
  })

  if (view.unreadable) return result('unreadable', `Sōba can't see ${app}'s balance`, null, null)
  if (view.readAt === null) return result('checking', `Checking your ${app} balance…`, null, null)
  if (view.fees && view.fees.have < view.fees.need) {
    const { coin } = view.fees
    return result('no-fees', `No ${coin} for fees`, `Add ${coin}`, { kind: 'fund' })
  }

  const floor = Math.max(view.minUsd ?? 0, DUST_USD)
  if (free >= floor) {
    if (spendUsd <= free + 1e-9) return result('ready', '', null, null)
    return result('over', `Up to ${formatUsd(free)} on ${app}`, `Use ${formatUsd(free)}`, {
      kind: 'size',
      usd: free,
    })
  }

  const needed = view.free?.name ?? 'trading'
  const away = [...view.elsewhere].sort((a, b) => b.usd - a.usd).find((w) => w.usd >= floor)
  if (away) {
    const usd = formatUsd(away.usd)
    return view.canMove
      ? result('elsewhere', `${usd} is on ${app} ${away.name}, not ${needed}`, `Move ${usd} to ${needed}`, {
          kind: 'move',
          from: away.name,
          to: needed,
          usd: away.usd,
          coin: away.coin,
        })
      : result('elsewhere', `${usd} is on ${app} ${away.name}, not ${needed}`, `Move it on ${app}`, {
          kind: 'at-app',
          from: away.name,
          to: needed,
        })
  }
  if (view.inUseUsd >= DUST_USD)
    return result(
      'in-use',
      `All ${formatUsd(view.totalUsd ?? view.inUseUsd)} is in open trades`,
      'Add money',
      {
        kind: 'fund',
      },
    )
  if (free >= DUST_USD)
    return result('below-min', `${app} needs at least ${formatUsd(floor)} an order`, 'Add money', {
      kind: 'fund',
    })
  if ((view.totalUsd ?? 0) >= DUST_USD)
    return result('empty', `No cash free on ${app}`, 'Add money', { kind: 'fund' })
  return result('empty', `No money on ${app} ${view.world} yet`, 'Add money', { kind: 'fund' })
}

/** A few words for an app's Home row and the website's chip: "on spot", "no money yet". */
export function readinessShort(r: Readiness): string | null {
  switch (r.state) {
    case 'elsewhere':
      return r.fix && (r.fix.kind === 'move' || r.fix.kind === 'at-app')
        ? `all on ${r.fix.from}`
        : 'money elsewhere'
    case 'in-use':
      return 'all in trades'
    case 'below-min':
      return 'under the minimum'
    case 'empty':
      return 'no money yet'
    case 'no-fees':
      return r.copy.replace(/^No /, 'no ')
    default:
      return null
  }
}

/**
 * How to move money between an app's own wallets in the app itself, where
 * Sōba can't (Binance Demo has no transfer API; the funding moves until Sōba
 * makes them): the steps, as short lines.
 */
export const MOVE_AT_APP: Partial<Record<'binance' | 'bybit' | 'okx', { app: string; steps: string }>> = {
  // "USD-M": the glasses' font has no Ⓢ.
  binance: { app: 'Binance', steps: 'Assets → Transfer → Spot to USD-M Futures' },
  bybit: { app: 'Bybit', steps: 'Assets → Transfer → Funding to Unified Trading' },
  okx: { app: 'OKX', steps: 'Assets → Transfer → Funding to Trading' },
}

/** Providers' own pages for money Sōba can't move itself (faucets, demo resets, cash in). */
export const FUND_LINKS = {
  hyperliquidFaucet: 'https://app.hyperliquid-testnet.xyz/drip',
  hyperliquidDeposit: 'https://app.hyperliquid.xyz/portfolio',
  binanceDemo: 'https://demo.binance.com/en/my/wallet/account/main',
  coinbase: 'https://www.coinbase.com/',
  tonTestGiver: 'https://t.me/testgiver_ton_bot',
  baseSepoliaFaucet: 'https://portal.cdp.coinbase.com/products/faucet',
  arbitrumSepoliaFaucet: 'https://faucet.quicknode.com/arbitrum/sepolia',
} as const

/**
 * One way to get money to an app, in the order Add money lists them:
 * a move inside the app, its practice top-up, a deposit address, or its own page.
 */
export type FundRoute =
  | { kind: 'move-funding'; title: string; detail: string; coin: string; amountUsd: number }
  | { kind: 'move-spot'; title: string; detail: string; amountUsd: number }
  | { kind: 'top-up'; title: string; detail: string; usd: number }
  | {
      kind: 'deposit'
      title: string
      detail: string
      /** Which address: the exchange's, Polymarket's bridge, the wallet itself, or Hyperliquid's steps. */
      source: 'exchange' | 'polymarket' | 'wallet' | 'hyperliquid'
      /** Hyperliquid: the one wallet a deposit must come from. */
      from?: string
      minUsd?: number
    }
  | { kind: 'at-app'; title: string; detail: string; steps: string[]; url: string | null }

/** Add money on one app: where its money is, and the ways to get more there. */
export interface FundView {
  connectionId: string
  app: string
  venue: string
  world: 'Real' | 'Demo'
  totalUsd: number | null
  free: AppWallet | null
  elsewhere: AppWallet[]
  readiness: Pick<Readiness, 'state' | 'copy' | 'fixCopy' | 'freeUsd'> & { short: string | null }
  routes: FundRoute[]
}

/** The reason and its fix as lines (a refusal, a lens notice, a Telegram reply). */
export const readinessLines = (r: Readiness): string[] => [r.copy, ...(r.fixCopy ? [r.fixCopy] : [])]

/** The review's line: "Uses $10 of $48 free". */
export const usesLine = (spendUsd: number, freeUsd: number): string =>
  `Uses ${formatUsd(spendUsd)} of ${formatUsd(freeUsd)} free`
