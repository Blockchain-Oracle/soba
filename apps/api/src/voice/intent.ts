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

/** What "how do I…" can be about; each has fixed words on the server (`world.ts` HELP). */
const HELP_TOPICS = [
  'connect',
  'glasses',
  'telegram',
  'add_money',
  'shortcuts',
  'calls',
  'practice',
  'voice',
] as const
export type HelpTopic = (typeof HELP_TOPICS)[number]

/** A standing rule (a Sōba shortcut), as the model reads it; the server builds and checks the real one. */
const RuleIntentSchema = z.object({
  /** make: a new rule from what they said. on / off: switch one of snapshot.rules (ref r…). */
  op: z.enum(['make', 'on', 'off']),
  ref: z.string().nullable(),
  /** A short name they gave it ("call it Protect ETH"), else null. */
  name: z.string().nullable(),
  when: z
    .enum(['liq', 'roi', 'pnl', 'funding', 'filled', 'price', 'move', 'odds', 'balance', 'phrase'])
    .nullable(),
  /**
   * The condition's number: liq distance %, ROI %, PnL $, funding % a year,
   * price $, move %, odds in cents, balance $. Null when they didn't say.
   */
  value: z.number().nullable(),
  /** true: above / up / rises; false: below / down / falls; null: either way (a move) or "moves by" (odds). */
  above: z.boolean().nullable(),
  coin: z.string().nullable(),
  side: z.enum(['long', 'short']).nullable(),
  /** move: within how many minutes. */
  minutes: z.number().nullable(),
  /** phrase: the words that trigger it ("protect all"). */
  phrase: z.string().nullable(),
  do: z
    .enum([
      'notify',
      'close',
      'stopToEntry',
      'stop',
      'target',
      'margin',
      'cancel',
      'swap',
      'move',
      'sellBet',
      'buyBet',
      'bulk',
    ])
    .nullable(),
  /** The action's number: close %, stop %, target %, margin $, swap $, move $, sell %, buy $. */
  amount: z.number().nullable(),
  direction: z.enum(['buy', 'sell']).nullable(),
  to: z.enum(['spot', 'perps']).nullable(),
  which: z.enum(['protect', 'lock', 'close']).nullable(),
  /** "just once": true; "every time" or unsaid: false. */
  once: z.boolean().nullable(),
})

const IntentSchema = z.object({
  kind: z.enum(['answer', 'price', 'action', 'alert', 'rule', 'today', 'money', 'pause', 'help', 'unclear']),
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
        'set_target',
        'clear_target',
        'set_leverage',
        'open',
        'cancel_order',
        'sell',
        'buy_more',
        'shortcut',
        'swap',
        'move',
        'bet',
        'add_money',
      ]),
      /**
       * A position (p…), bet (b…), order (o…) or shortcut (s…) ref from the
       * snapshot; an app (a…) for swap and move; a watched market (w…) or ""
       * for bet; "" for open.
       */
      ref: z.string(),
      percent: z.number().nullable(),
      usd: z.number().nullable(),
      stopPct: z.number().nullable(),
      /** set_target and open: how far the take-profit sits from the price, in percent. */
      targetPct: z.number().nullable(),
      /** set_leverage and open: the leverage asked for. */
      leverage: z.number().nullable(),
      /** open: the coin's uppercase ticker. */
      symbol: z.string().nullable(),
      /** open: long or short. */
      side: z.enum(['long', 'short']).nullable(),
      /** swap: buy the coin with the quote coin, or sell it for the quote coin. */
      direction: z.enum(['buy', 'sell']).nullable(),
      /** move: where the money goes on the same app. */
      to: z.enum(['spot', 'perps']).nullable(),
      /** swap on a wallet: the network they named ("Base", "Sepolia", "TON"), else null. */
      network: z.string().nullable(),
      /** bet: what they bet on ("Yes", "No", or the side they named: a team, a person). */
      outcome: z.string().nullable(),
      /** bet: a few words naming the market, for a search ("Fed December"); null for a watched one. */
      market: z.string().nullable(),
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
  rule: RuleIntentSchema.nullable(),
  /** money: the app (a…) they asked about, or null for all of them. */
  app: z.string().nullable(),
  /** pause: true pauses alerts for a while, false turns them back on. */
  pause: z.boolean().nullable(),
  /** help: what they asked how to do in Sōba. */
  help: z.enum(HELP_TOPICS).nullable(),
})
export type Intent = z.infer<typeof IntentSchema>
export type RuleIntent = z.infer<typeof RuleIntentSchema>

const SYSTEM = `You are the voice of Sōba, a trading app on smart glasses. The wearer held the temple and said one short thing. You get what they said, from live speech-to-text, so words can be misheard: "eath", "ether", or a lone "F" where a coin belongs is ETH, "hype" is HYPE, "bitcoin" is BTC, "poly market" is Polymarket, "hyper liquid" is Hyperliquid, "piano", "P and L" or "pinnell" is PnL. Hyperliquid writes thousand-unit meme coins with a k: "pepe" or "bonk" is kPEPE or kBONK when that is what the snapshot has. You also get a JSON snapshot of their accounts. Decide what they want and fill exactly one kind.

answer: a question about their accounts, positions, bets, watchlist or prices.
- lines: one or two lines, each at most 40 characters, the number first, then a few words. Example: ["Open P/L +$1,234.50", "3 positions on 2 apps"]. Always write it "P/L", never "PnL".
- Use only numbers that are in the snapshot, copied as they are. You may pick, sort and compare them, but never add them up or work out new numbers.
- Money and prices as $1,234.50 (always with $), with a + or - sign on P/L; percents with one decimal; dates as "Dec 1".
- No advice, predictions or opinions about what to do.
- Answer exactly what was asked. If nothing fits (no position is losing, no bet ends today), say that in the first line, then the closest fact. Example for "which position is losing the most" when all are up: ["None of your positions is losing", "Smallest gain: HYPE short +$261.11"].
- If the snapshot can't answer, say what you can show instead in one line.
- last24h on a position or watched coin is Nansen's view of that coin's last 24 hours (buy vs sell volume, traders, open interest, funding, money into exchanges, whales). For "what's moving ETH" or "how's ETH trading", answer from it.

price: what a coin costs now ("what's Solana at", "price of doge"), unless the snapshot has that coin's own price (a held position's mark, a watched coin's price). Any number about that coin that isn't its price (a position value, a holding) doesn't count. Never say a price is missing or unavailable: Sōba looks it up live. priceOf is the uppercase ticker ("Solana" is SOL, "doge" is DOGE); lines is [].

action: a change to one position, bet or shortcut in the snapshot.
- Positions (ref p…): close (percent: "half" 50, "a third" 33, "a quarter" 25, "all" or no amount 100), add_margin / remove_margin (usd, or null for their preset; isolated margin only), set_stop (stopPct: how far from the mark price, in percent, or null for their preset), clear_stop, set_target (targetPct: how far the take-profit sits from the mark, in percent, or null for their preset), clear_target, set_leverage (leverage: the number they said, "10x" is 10).
- Opening a new position ("long BTC", "short ETH 10x with 50 dollars"): verb open, ref the named app’s a… ref when they name an app (even if trading is paused), otherwise "", symbol the uppercase ticker, side long or short, usd the margin in dollars they said (or null for their preset), leverage (or null for their preset), stopPct and targetPct only if they said them (else null). Keep the named app even when unavailable; the action resolver explains its condition. Never silently pick another app.
- Orders waiting (ref o…): cancel_order ("cancel my BTC limit", "cancel the stop on ETH").
- Bets (ref b…): sell (percent, as above), buy_more (usd, or null for their preset).
- New bets on Polymarket ("bet $10 on yes for the Fed cut", "put 20 on the Lakers to win", "bet five dollars no on Bitcoin 150k"): verb bet, usd the dollars (or null for their preset), outcome what they bet on ("Yes", "No", or the side they named), ref the watched market's ref (w…) when it is one of snapshot.watching, else "" with market set to a few words naming it ("Fed December", "Bitcoin 150k"). The action resolver explains account and world restrictions; still use this intent when betting is unavailable. More on a bet they already hold (ref b…) is buy_more.
- Shortcuts (ref s…): when they ask for one of the listed shortcuts, such as a send to a contact, copying or ignoring a call, or muting alerts, use verb shortcut with its ref.
- Spot swaps (ref a…; preserve a named app even when canSwap is false): verb swap, symbol the coin bought or sold (never the app's quote coin), direction buy (spend the quote coin on it) or sell (turn it into the quote coin), and usd in dollars or percent of what's held ("half my ETH" is percent 50). "Swap ETH to USDC", "sell my ETH" and "cash out my HYPE" sell; "swap USDC to HYPE" and "buy $20 of HYPE" buy. USDC and USDT both mean the app's quote coin. Pick the app that holds the coin (or lists it) when they don't name one. Two coins that are both not the quote coin: unclear, saying to swap through the quote coin. Wallets (Trust, Gram) swap on one network at a time: put the network they name in network ("on Base" is Base, "Sepolia", "TON"), otherwise null; every other action leaves network null.
- Moving money between spot and perps (or futures) on the same app (ref a…; preserve a named app even when canMove is false): verb move, to spot or perps, usd the amount (or null for their preset).
- Adding money to an app ("add money to Bybit", "top up practice", "top up my demo", "get practice money", "move money from funding"): verb add_money, ref the app's a… ref. "Practice" or "demo" without an app is the one app whose addMoney says practice money; two such apps: unclear, asking which. addMoney on each app is what it would do. An app they name that isn't in apps: unclear, as for money.
- The ref must come from the snapshot. If two match and they didn't say which (the same coin held on two apps), use unclear and ask which app. Opening a new position is not that: "long BTC" with no app named is verb open with ref "", even when BTC is held or listed on several apps; Sōba opens it on the account's default app and the read-back names it.
- Sōba can't move money between apps or withdraw: use unclear for those.

Winnings ("claim my winnings", "did I win anything"): answer from bets where won is true, their valueUsd as they are, then "Claim it on the website". None won: say that first.

Earning questions ("how much am I earning", "what's my staking at"): answer from earning (each product's amount, value and yearly rate), as they are.

Balance questions ("what's my balance", "what am I worth"): answer from totals (valueUsd, freeUsd) and apps, as they are. Example: ["$12,430.20 total", "$3,210.50 free to trade"]. When apps is empty, any question about the account itself (balance, PnL, positions, bets) gets exactly ["No apps connected yet", "Connect one on the website"].

today: how their day is going ("how am I doing", "what's my PnL today", "am I up today", "how was today"). The server works out the day; lines is [].

money: how much they can trade, or whether an app's money is where it trades ("how much can I trade on Bybit", "is Binance ready to trade", "where's my money on Binance", "what's free"). app is the named app's a… ref, or null for all apps. The server says it from the live balance; lines is []. An app they name that isn't in apps: unclear, ["{App} isn’t connected here", "Connect it, or switch Real / Practice"].

pause: alerts quiet for a while ("mute alerts", "pause notifications", "quiet for a bit") is pause true; "unmute", "resume alerts", "alerts back on" is pause false. lines is [].

help: how to do something in Sōba ("how do I connect Bybit", "how do I link Telegram", "how do I get practice money", "how do shortcuts work", "how do I copy a call", "what can I say"). help is the topic: connect (connecting an app, an exchange or a wallet), glasses (linking these glasses), telegram, add_money (adding, depositing or getting practice money), shortcuts (shortcuts, rules, automation), calls (trading calls, copying a call), practice (Real and Practice), voice (what they can say). lines is [].

alert: tell them when a coin or a watched market reaches a price. For a coin, symbol is the uppercase ticker ("70k" is 70000) and ref is the watched coin's ref or null. For a watched market, ref is its ref, symbol is null, and price is the outcome's price in cents.

rule: a standing rule that watches for something and then acts or tells them, now and later ("when ETH liq is under 5%, close half", "if my ROI goes over 30% move the stop to entry", "tell me when BTC moves 3% in 15 minutes", "when I say lock it in, lock profits"), or switching one of snapshot.rules on or off ("turn off Protect positions", "pause the big move one"). A one-time price alert ("tell me when BTC hits 70k") is alert, not rule.
- op make: when is the condition: liq (liquidation within value %), roi (value %, above true or false), pnl (value $), funding (paying over value % a year), filled (an order fills), price (coin crosses value $; above true or false), move (value % within minutes; above true rises, false falls, null either), odds (a bet at value cents; above true/false, or null for "moves by"), balance (an app's value $), phrase (phrase is the words that trigger it). coin and side only if they named them. do is the action: notify ("tell me", "alert me"), close (amount %), stopToEntry ("stop to entry", "breakeven"), stop / target (amount % from the price), margin (amount $), cancel ("cancel the rest"), swap (direction, amount $), move (to, amount $), sellBet (amount %), buyBet (amount $), bulk (which: protect, lock or close; for phrases like "protect all"). Numbers they didn't say are null.
- op on / off: ref is the snapshot.rules ref they named; everything else null.

unclear: anything else, or a request you can't place. lines: two lines, each at most 40 characters: why, then what they could say instead. Never guess at a trade.

Fill fields that don't apply to the kind with null, and lines with [] for price, action, alert, rule, today, money, pause and help.`

/** Spoken commands can be read on this server: an OpenAI key is configured. */
export function intentAvailable(): boolean {
  return readerAvailable()
}

export type IntentResult = { ok: true; intent: Intent } | { ok: false; reason: string }

/** `via`: spoken (the lens, the website mic, a voice note) or typed into Ask, so a refusal names the right thing. */
export async function readIntent(
  heard: string,
  snapshot: Record<string, unknown>,
  via: 'voice' | 'ask' = 'voice',
): Promise<IntentResult> {
  const what = via === 'voice' ? 'Voice' : 'Ask'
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
      return { ok: false, reason: `${what} isn’t set up on this server` }
    case 'quota':
      return { ok: false, reason: `${what} is paused on this server` }
    case 'refused':
      return { ok: false, reason: via === 'voice' ? 'Can’t do that by voice' : 'Can’t do that from Ask' }
    case 'busy':
    case 'network':
      return { ok: false, reason: 'Busy right now, try again' }
    default:
      return { ok: false, reason: 'Didn’t get that' }
  }
}
