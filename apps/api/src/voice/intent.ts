import { z } from 'zod'
import { readerAvailable, readStructured } from '../llm/reader'

/**
 * Turns one spoken command into a question, an action or an alert, with OpenAI
 * reading the words against a small snapshot of the user's accounts. Structured
 * outputs keep the answer's shape fixed; `resolveIntent` then checks every
 * value. No reasoning and the fast tier, because the wearer is waiting with the
 * lens on "Working it out": the job is matching words to a list, not thinking.
 */

const TIMEOUT_MS = 20_000

export const IntentSchema = z.object({
  kind: z.enum(['answer', 'price', 'action', 'alert', 'unclear']),
  /** answer: one or two short lines. unclear: one short line on why, and what to say instead. */
  lines: z.array(z.string()),
  /** price: the coin's ticker, looked up live on the server. Else null. */
  priceOf: z.string().nullable(),
  action: z
    .object({
      verb: z.enum([
        'close',
        'add_margin',
        'remove_margin',
        'set_stop',
        'clear_stop',
        'sell',
        'buy_more',
        'shortcut',
      ]),
      /** A position (p…), bet (b…) or shortcut (s…) ref from the snapshot. */
      ref: z.string(),
      percent: z.number().nullable(),
      usd: z.number().nullable(),
      stopPct: z.number().nullable(),
    })
    .nullable(),
  alert: z
    .object({
      /** A coin's ticker, or null for a watched market. */
      symbol: z.string().nullable(),
      /** A watched item's ref (w…), or null. */
      ref: z.string().nullable(),
      /** USD for a coin; the outcome's price in cents for a market. */
      price: z.number(),
    })
    .nullable(),
})
export type Intent = z.infer<typeof IntentSchema>

const SYSTEM = `You are the voice of Sōba, a trading app on smart glasses. The wearer held the temple and said one short thing. You get what they said, from live speech-to-text, so words can be misheard: "eath", "ether", or a lone "F" where a coin belongs is ETH, "hype" is HYPE, "bitcoin" is BTC, "poly market" is Polymarket, "hyper liquid" is Hyperliquid, "piano", "P and L" or "pinnell" is PnL. Hyperliquid writes thousand-unit meme coins with a k: "pepe" or "bonk" is kPEPE or kBONK when that is what the snapshot has. You also get a JSON snapshot of their accounts. Decide what they want and fill exactly one kind.

answer: a question about their accounts, positions, bets, watchlist or prices.
- lines: one or two lines, each at most 40 characters, the number first, then a few words. Example: ["Open PnL +$1,234.50", "3 positions on 2 apps"].
- Use only numbers that are in the snapshot, copied as they are. You may pick, sort and compare them, but never add them up or work out new numbers.
- Money and prices as $1,234.50 (always with $), with a + or - sign on PnL; percents with one decimal; dates as "Dec 1".
- No advice, predictions or opinions about what to do.
- Answer exactly what was asked. If nothing fits (no position is losing, no bet ends today), say that in the first line, then the closest fact. Example for "which position is losing the most" when all are up: ["None of your positions is losing", "Smallest gain: HYPE short +$261.11"].
- If the snapshot can't answer, say what you can show instead in one line.
- last24h on a position or watched coin is Nansen's view of that coin's last 24 hours (buy vs sell volume, traders, open interest, funding, money into exchanges, whales). For "what's moving ETH" or "how's ETH trading", answer from it.

price: what a coin costs now, when the snapshot has no price for it ("what's Solana at", "price of doge"). Never say a price is missing: Sōba looks it up live. priceOf is the uppercase ticker ("Solana" is SOL, "doge" is DOGE); lines is [].

action: a change to one position, bet or shortcut in the snapshot.
- Positions (ref p…): close (percent: "half" 50, "a third" 33, "a quarter" 25, "all" or no amount 100), add_margin / remove_margin (usd, or null for their preset; isolated margin only), set_stop (stopPct: how far from the mark price, in percent, or null for their preset), clear_stop.
- Bets (ref b…): sell (percent, as above), buy_more (usd, or null for their preset).
- Shortcuts (ref s…): when they ask for one of the listed shortcuts, such as a send to a contact, copying or ignoring a call, or muting alerts, use verb shortcut with its ref.
- The ref must come from the snapshot. If two match and they didn't say which (the same coin on two apps), use unclear and ask which app.
- Sōba can't open new positions, move money between apps, or trade anything that isn't in the snapshot: use unclear for those.

alert: tell them when a coin or a watched market reaches a price. For a coin, symbol is the uppercase ticker ("70k" is 70000) and ref is the watched coin's ref or null. For a watched market, ref is its ref, symbol is null, and price is the outcome's price in cents.

unclear: anything else, or a request you can't place. lines: two lines, each at most 40 characters: why, then what they could say instead. Never guess at a trade.

Fill fields that don't apply to the kind with null, and lines with [] for price, action and alert.`

/** Spoken commands can be read on this server: an OpenAI key is configured. */
export function intentAvailable(): boolean {
  return readerAvailable()
}

export type IntentResult = { ok: true; intent: Intent } | { ok: false; reason: string }

export async function readIntent(heard: string, snapshot: Record<string, unknown>): Promise<IntentResult> {
  const read = await readStructured({
    name: 'intent',
    schema: IntentSchema,
    instructions: SYSTEM,
    text: `They said: "${heard}"\n\nTheir accounts:\n${JSON.stringify(snapshot)}`,
    effort: 'none',
    fast: true,
    timeoutMs: TIMEOUT_MS,
  })
  if (read.ok) return { ok: true, intent: read.value }
  switch (read.failure) {
    case 'unset':
    case 'auth':
      return { ok: false, reason: 'Voice isn’t set up on this server' }
    case 'quota':
      return { ok: false, reason: 'Voice is paused on this server' }
    case 'refused':
      return { ok: false, reason: 'Can’t do that by voice' }
    case 'busy':
    case 'network':
      return { ok: false, reason: 'Busy right now, try again' }
    default:
      return { ok: false, reason: 'Didn’t get that' }
  }
}
