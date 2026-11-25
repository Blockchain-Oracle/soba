import { GLYPH } from '@soba/core'
import { z } from 'zod'
import { formatQty, formatUsd } from '../cards/numbers'

/**
 * One transfer in or out of a connected wallet, read from a Nansen Smart
 * Alert delivery (see moves.ts). Nansen sends no structured transfer fields,
 * only the alert, the chain and a Telegram-style message (seen 2026-11-25):
 *
 *   📥 [wallet](…profiler?address=0x…) received 7.31M #USDT ($7.28M) from [them](…) @ $1
 *   📤 [wallet](…) sent 5.56M #USDC ($5.55M) to [them](…) @ $1
 *   #Ethereum | [Txn](https://etherscan.io/tx/0x…) | …
 *
 * Sōba keeps only direction, amount, coin, USD value, chain and transaction.
 * The wallet labels in the message are Nansen's, which its redistribution
 * guide doesn't allow showing, so they are never read.
 */
export interface WalletMove {
  /** Unique per transfer, so a repeated delivery is shown once. */
  key: string
  /** Nansen's alert id: which connected wallet this is about. */
  alertId: string
  direction: 'in' | 'out'
  symbol: string
  amount: number | null
  valueUsd: number | null
  /** Nansen's chain name: "ethereum", "base". */
  chain: string | null
  txHash: string | null
}

const DeliverySchema = z.object({
  alert: z.object({ id: z.string() }),
  event: z.object({ chain: z.string().nullish(), timestamp: z.string().nullish() }).partial().nullish(),
  message: z.string(),
})

/** "[text](url)" → "[text]", so the sentence reads plainly. */
const unlink = (s: string) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '[$1]')
const MOVE =
  /(📥|📤)\s*\[[^\]]*\]\s+(received|sent|bought|sold)\s+([\d.,]+)\s*([KMB]?)\s+#(\S+)\s+\(\$([\d.,]+)\s*([KMB]?)\)/i
const TX = /\/tx\/(0x[0-9a-fA-F]{64})/

/** "7.31" + "M" → 7_310_000. */
function amountOf(digits: string, unit: string): number | null {
  const n = Number(digits.replace(/,/g, ''))
  if (!Number.isFinite(n)) return null
  const scale = { K: 1e3, M: 1e6, B: 1e9 }[unit.toUpperCase()] ?? 1
  return n * scale
}

/** Reads one delivery; null when it isn't a transfer Sōba understands. */
export function parseDelivery(payload: unknown): WalletMove | null {
  const parsed = DeliverySchema.safeParse(payload)
  if (!parsed.success) return null
  const { alert, event, message } = parsed.data
  const m = MOVE.exec(unlink(message))
  if (!m) return null
  const [, arrow, verb = '', digits = '', unit = '', token = '', usd = '', usdUnit = ''] = m
  const direction = arrow === '📥' || /received|bought/i.test(verb) ? 'in' : 'out'
  const txHash = TX.exec(message)?.[1]?.toLowerCase() ?? null
  const symbol = token.replace(/[^A-Za-z0-9.]/g, '').toUpperCase()
  return {
    key: `nansen:${alert.id}:${txHash ?? event?.timestamp ?? ''}:${symbol}:${direction}`,
    alertId: alert.id,
    direction,
    symbol,
    amount: amountOf(digits, unit),
    valueUsd: amountOf(usd, usdUnit),
    chain: event?.chain ?? null,
    txHash,
  }
}

const CHAIN_NAMES: Record<string, string> = {
  ethereum: 'Ethereum',
  base: 'Base',
  arbitrum: 'Arbitrum',
  polygon: 'Polygon',
  bnb: 'BNB Chain',
}

/** The alert's words: "Received 1.2 ETH", "$3,840", "on Base". */
export function walletMoveWords(move: Omit<WalletMove, 'key' | 'alertId'>): {
  lines: string[]
  summary: string
} {
  const verb = move.direction === 'in' ? 'Received' : 'Sent'
  const what = `${move.amount !== null ? `${formatQty(move.amount)} ` : ''}${move.symbol}`
  const worth = move.valueUsd !== null ? formatUsd(move.valueUsd) : null
  const chain = move.chain ? (CHAIN_NAMES[move.chain] ?? move.chain) : null
  const lines = [`${verb} ${what}`, ...(worth ? [worth] : []), ...(chain ? [`on ${chain}`] : [])]
  return { lines, summary: [`${verb} ${what}`, worth, chain].filter(Boolean).join(` ${GLYPH.dot} `) }
}
