import type { Ticket } from '@soba/core'
import { z } from 'zod'
import { readerAvailable, readStructured } from '../llm/reader'

/**
 * Reads a Telegram message (text, a caption, or a screenshot of a call) into one
 * trade ticket with OpenAI, using structured outputs so the answer always has
 * the ticket's shape. Then plain checks make sure it is a coherent trade before
 * it reaches the glasses. The message itself is never stored, here or at OpenAI.
 */

const TIMEOUT_MS = 30_000

// What the model fills in. Plain types here; ranges and ordering are checked after.
const ReadSchema = z.object({
  isCall: z.boolean(),
  /** A few words on why it isn't a call (for the reply), or "". */
  reason: z.string(),
  ticket: z
    .object({
      symbol: z.string(),
      side: z.enum(['long', 'short']),
      leverage: z.number().nullable(),
      entryLow: z.number().nullable(),
      entryHigh: z.number().nullable(),
      stop: z.number().nullable(),
      targets: z.array(z.number()),
    })
    .nullable(),
})

const SYSTEM = `You read trading calls that people forward from Telegram and turn each into one ticket.

A call names a coin or ticker and a direction, and usually an entry, a stop loss, take-profit targets and leverage. Messages are often messy: emojis, hashtags, several languages, "TP1/TP2/TP3", "SL", "Entry zone", "Cross 10x", screenshots of a trading app.

Fill the ticket like this:
- symbol: the base asset only, uppercase, without the quote currency or decorations. "BTC/USDT" -> "BTC", "#SOLUSDT" -> "SOL", "$ETH" -> "ETH", "1000PEPEUSDT" -> "1000PEPE".
- side: "long" for long, buy, bullish, calls; "short" for short, sell, bearish, puts.
- leverage: the number before "x" ("10x", "Cross 20x" -> 20). null if none is given.
- entryLow / entryHigh: an entry range gives both, low first. A single entry price gives the same number in both. "Market", "now", "CMP" or no entry gives null in both.
- stop: the stop-loss price. null if none, or if it is only a percentage.
- targets: take-profit prices in order (TP1 first). [] if none.
- Numbers are plain: "64.5k" -> 64500, "0.000012" stays as is, no thousands separators.

Set isCall to false and ticket to null when the message is not one new trade to take: news, chatter, an advert, a results post ("TP1 hit", "+120% profit"), a closed trade, or a watchlist of several coins without one clear trade. Give the reason in a few plain words. When one message calls several coins, take the first.`

/** Calls can be read on this server: an OpenAI key is configured. */
export function parsingAvailable(): boolean {
  return readerAvailable()
}

export type ReadResult = { ok: true; ticket: Ticket } | { ok: false; reason: string; retryable?: boolean }

/**
 * Plain checks on what the model read: a real symbol, an ordered entry range, and
 * a stop and targets on the right side of the entry for the direction. A call
 * that fails these is shown as unreadable instead of becoming a wrong trade.
 */
export function checkTicket(raw: z.infer<typeof ReadSchema>['ticket']): ReadResult {
  if (!raw) return { ok: false, reason: 'No trade in it' }
  const symbol = raw.symbol
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/(USDT|USDC|USD|PERP)$/, '')
  if (!symbol || symbol.length > 20) return { ok: false, reason: 'No coin named' }
  const positive = (n: number | null) => (n !== null && Number.isFinite(n) && n > 0 ? n : null)
  let entryLow = positive(raw.entryLow)
  let entryHigh = positive(raw.entryHigh)
  if (entryLow === null) entryLow = entryHigh
  if (entryHigh === null) entryHigh = entryLow
  if (entryLow !== null && entryHigh !== null && entryLow > entryHigh)
    [entryLow, entryHigh] = [entryHigh, entryLow]
  const leverage = positive(raw.leverage)
  const stop = positive(raw.stop)
  const targets = raw.targets.filter((t) => Number.isFinite(t) && t > 0)
  const long = raw.side === 'long'
  const entryMid = entryLow !== null && entryHigh !== null ? (entryLow + entryHigh) / 2 : null
  if (entryMid !== null) {
    if (stop !== null && (long ? stop >= entryMid : stop <= entryMid)) {
      return { ok: false, reason: `The stop is on the wrong side for a ${raw.side}` }
    }
    if (targets.some((t) => (long ? t <= entryMid : t >= entryMid))) {
      return { ok: false, reason: `A target is on the wrong side for a ${raw.side}` }
    }
  }
  if (leverage !== null && leverage > 200) return { ok: false, reason: 'The leverage looks wrong' }
  return {
    ok: true,
    ticket: {
      symbol,
      side: raw.side,
      leverage,
      entryLow,
      entryHigh,
      stop,
      // Targets in the order they would be reached.
      targets: [...targets].sort((a, b) => (long ? a - b : b - a)),
    },
  }
}

/** Read one message. `image`: a photo from the message (a chart or a screenshot of the call). */
export async function readCall(input: {
  text: string
  sourceTitle?: string
  image?: { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' }
}): Promise<ReadResult> {
  const text = [
    input.sourceTitle ? `From: ${input.sourceTitle}` : '',
    input.text ? `Message:\n${input.text}` : 'Message: (only the picture)',
  ]
    .filter(Boolean)
    .join('\n\n')
  // Reading one call is quick work; low effort keeps it to a second or two.
  const read = await readStructured({
    name: 'ticket',
    schema: ReadSchema,
    instructions: SYSTEM,
    text,
    image: input.image,
    effort: 'low',
    timeoutMs: TIMEOUT_MS,
  })
  if (!read.ok) {
    switch (read.failure) {
      case 'unset':
      case 'auth':
        return { ok: false, reason: 'Call reading isn’t set up on this server yet' }
      case 'quota':
        return {
          ok: false,
          reason: 'Call reading is paused on this server. Try again later.',
          retryable: true,
        }
      case 'busy':
        return { ok: false, reason: 'Busy right now. Send it again in a minute.', retryable: true }
      case 'network':
        return { ok: false, reason: 'Couldn’t reach the reader. Send it again.', retryable: true }
      default:
        return { ok: false, reason: 'Couldn’t read that one' }
    }
  }
  if (!read.value.isCall)
    return { ok: false, reason: read.value.reason || 'That doesn’t look like a trade call' }
  return checkTicket(read.value.ticket)
}
