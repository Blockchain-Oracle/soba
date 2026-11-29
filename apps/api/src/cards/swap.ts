import { type CardAction, DEMO_WALLET_NAME, GLYPH, type Mode, PRESET_CHOICES, type VenueId } from '@soba/core'
import type { SwapOrder, TransferOrder } from '../venues/types'
import { formatQty, formatUsdPrice } from './numbers'
import { where } from './open'

/** Who approves: the person in their wallet app, or Sōba for its own demo wallet (no app to open). */
function approveLine(wallet: string, prompts: number): string {
  if (wallet.startsWith(DEMO_WALLET_NAME)) return 'Sōba signs it from the demo wallet'
  return prompts > 1 ? `Approve twice in ${wallet}` : `Approve in ${wallet}`
}

/**
 * The words for a swap and for a spot ↔ perps move: the same on the website's
 * read-back, the lens and a spoken ticket. The lens label is short ("Buy
 * HYPE") with the amount as its tag; the read-back's first line says it all.
 */

const usd = (n: number) =>
  `$${n.toLocaleString('en-US', n % 1 === 0 ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** "Swap $25 USDC to HYPE" (the G2 font has no arrow), from the order and the coin's price now. */
export function swapWords(
  order: SwapOrder,
  ctx: { price: number; quote: string; venue: VenueId; mode: Mode },
): Pick<CardAction, 'label' | 'confirm' | 'tag'> {
  const buying = order.sell === ctx.quote
  const coin = buying ? order.buy : order.sell
  const amount = order.amountUsd / ctx.price
  return {
    label: `${buying ? 'Buy' : 'Sell'} ${coin}`,
    tag: usd(order.amountUsd),
    confirm: [
      {
        text: buying
          ? `Swap ${usd(order.amountUsd)} ${ctx.quote} to ${coin}`
          : `Swap ${usd(order.amountUsd)} of ${coin} to ${ctx.quote}`,
        tone: 'bright',
      },
      {
        text: buying
          ? `About ${formatQty(amount)} ${coin} at $${formatUsdPrice(ctx.price)}`
          : `Sells about ${formatQty(amount)} ${coin} at $${formatUsdPrice(ctx.price)}`,
        tone: 'normal',
      },
      where(ctx.venue, ctx.mode),
    ],
  }
}

/** "Move $25 to spot" and its read-back. The money stays on the same account. */
export function transferWords(
  order: TransferOrder,
  ctx: { quote: string; venue: VenueId; mode: Mode },
): Pick<CardAction, 'label' | 'confirm' | 'tag'> {
  const to = order.to === 'spot' ? 'spot' : ctx.venue === 'hyperliquid' ? 'perps' : 'futures'
  const from = order.to === 'spot' ? (ctx.venue === 'hyperliquid' ? 'perps' : 'futures') : 'spot'
  return {
    label: `Move to ${to}`,
    tag: usd(order.amountUsd),
    confirm: [
      { text: `Move ${usd(order.amountUsd)} ${ctx.quote} to ${to}`, tone: 'bright' },
      { text: `From ${from}, on this account only`, tone: 'normal' },
      where(ctx.venue, ctx.mode),
    ],
  }
}

// ── Wallets: the swap and the send are approved in the wallet itself ─────────

/** A coin amount as people say it: dollars for stablecoins, otherwise the coin. */
const sold = (amount: number, coin: string) =>
  coin === 'USDC' || coin === 'USDT'
    ? `${usd(Math.round(amount * 100) / 100)} ${coin}`
    : `${formatQty(amount)} ${coin}`

/**
 * "Swap 0.0081 ETH to USDC": the real quote's amounts, the least it accepts,
 * the wallet and network, and how many times the wallet will ask (a token
 * sale asks twice: allow it, then swap).
 */
export function walletSwapWords(
  order: SwapOrder,
  q: { sell: { amount: number }; buy: { amount: number; min: number }; prompts: number; network: string },
  ctx: { quote: string; wallet: string },
): Pick<CardAction, 'label' | 'confirm' | 'tag'> {
  const buying = order.sell === ctx.quote
  const coin = buying ? order.buy : order.sell
  return {
    label: `${buying ? 'Buy' : 'Sell'} ${coin}`,
    tag: usd(order.amountUsd),
    confirm: [
      { text: `Swap ${sold(q.sell.amount, order.sell)} to ${order.buy}`, tone: 'bright' },
      {
        text: `About ${formatQty(q.buy.amount)} ${order.buy} ${GLYPH.dot} min ${formatQty(q.buy.min)}`,
        tone: 'normal',
      },
      { text: `${ctx.wallet} ${GLYPH.dot} ${q.network}`, tone: 'dim' },
      { text: approveLine(ctx.wallet, q.prompts), tone: 'normal' },
    ],
  }
}

/** "Send 0.01 ETH on Base Sepolia" to an address typed on the website. */
export function walletSendWords(input: {
  amount: number
  asset: string
  network: string
  to: string
  wallet: string
}): Pick<CardAction, 'label' | 'confirm'> {
  const short = input.to.length > 14 ? `${input.to.slice(0, 6)}…${input.to.slice(-4)}` : input.to
  return {
    label: `Send ${sold(input.amount, input.asset)}`,
    confirm: [
      { text: `Send ${sold(input.amount, input.asset)} on ${input.network}`, tone: 'bright' },
      { text: `To ${short}`, tone: 'normal' },
      { text: approveLine(input.wallet, 1), tone: 'normal' },
    ],
  }
}

// ── The lens: swap and move from an account card ─────────────────────────────

const COIN = /^[A-Za-z0-9]{1,16}$/
const presetUsd = (raw: string) => {
  const n = Number(raw)
  return (PRESET_CHOICES.swapUsd as readonly number[]).includes(n) ? n : null
}

/** `swap|<connection>|<sell>|<buy>|<usd>`: only a preset amount decodes, so a tampered id swaps nothing. */
export function encodeSwap(connectionId: string, order: SwapOrder): string {
  const base = `swap|${connectionId}|${order.sell}|${order.buy}|${order.amountUsd}`
  return order.network ? `${base}|${order.network}` : base
}

const NETWORK = /^[a-z0-9-]{1,32}$/

export function decodeSwap(id: string): { connectionId: string; order: SwapOrder } | null {
  const parts = id.split('|')
  if ((parts.length !== 5 && parts.length !== 6) || parts[0] !== 'swap') return null
  const [, connectionId, sell, buy, raw, network] = parts as [string, string, string, string, string, string?]
  const amountUsd = presetUsd(raw)
  if (!connectionId || !COIN.test(sell) || !COIN.test(buy) || sell === buy || amountUsd === null) return null
  if (network !== undefined && !NETWORK.test(network)) return null
  return { connectionId, order: { sell, buy, amountUsd, ...(network ? { network } : {}) } }
}

/**
 * A wallet's swap on the lens, before its real quote: the amount at the coin's
 * market price ("about"), the wallet and network, and the approvals. The quote
 * and its minimum are fixed when it runs, after the tap.
 */
export function walletLensSwapWords(
  order: SwapOrder,
  ctx: { quote: string; price: number; wallet: string; network: string; prompts: number },
): Pick<CardAction, 'label' | 'confirm' | 'tag'> {
  const buying = order.sell === ctx.quote
  const coin = buying ? order.buy : order.sell
  const coinAmount = order.amountUsd / ctx.price
  return {
    label: `${buying ? 'Buy' : 'Sell'} ${coin} on ${ctx.network}`,
    tag: usd(order.amountUsd),
    confirm: [
      {
        text: buying
          ? `Swap ${usd(order.amountUsd)} ${ctx.quote} to ${coin}`
          : `Swap ${formatQty(coinAmount)} ${coin} to ${ctx.quote}`,
        tone: 'bright',
      },
      {
        text: buying
          ? `About ${formatQty(coinAmount)} ${coin}`
          : `About ${usd(order.amountUsd)} ${ctx.quote}`,
        tone: 'normal',
      },
      { text: `${ctx.wallet} ${GLYPH.dot} ${ctx.network}`, tone: 'dim' },
      {
        text: approveLine(ctx.wallet, ctx.prompts),
        tone: 'normal',
      },
    ],
  }
}

/** `move|<connection>|<spot|perps>|<usd>`: the destination is always this same account. */
export function encodeMove(connectionId: string, order: TransferOrder): string {
  return `move|${connectionId}|${order.to}|${order.amountUsd}`
}

export function decodeMove(id: string): { connectionId: string; order: TransferOrder } | null {
  const parts = id.split('|')
  if (parts.length !== 4 || parts[0] !== 'move') return null
  const [, connectionId, to, raw] = parts as [string, string, string, string]
  const amountUsd = presetUsd(raw)
  if (!connectionId || (to !== 'spot' && to !== 'perps') || amountUsd === null) return null
  return { connectionId, order: { to, amountUsd } }
}
