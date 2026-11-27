import { type Card, type CardEntry, type Condition, GLYPH, type Mode, VENUES, type VenueId } from '@soba/core'
import { compactUsd, formatUsd } from '@soba/glass-format'

/**
 * One connected app's home on the lens (`20-lens.md`, "App home"): what the
 * app holds and the way to act there, top to bottom.
 *
 *   1. why it can't act (and where to fix it), or New trade / New bet / Send;
 *      a won bet's Claim before anything else;
 *   2. "Protect N without a stop", when it can trade and something has none;
 *   3. its holdings, riskiest first (each opens its Detail);
 *   4. Orders (n);
 *   5. History, this app's only.
 *
 * Its Home row names the app and what it holds: "Hyperliquid · $2.44M · 3 positions".
 */

const DOT = ` ${GLYPH.dot} `

/** What an app is for on the lens: its first row when it can act. */
export type AppMain =
  | { kind: 'trade'; picks: string[] }
  | { kind: 'bet'; picks: string[] }
  /** `card` is null while there's no card to open yet: the row then says why. */
  | { kind: 'wallet'; card: string | null }
  | { kind: 'spot'; card: string | null }

export interface AppHomeInput {
  conn: { id: string; venue: VenueId; mode: Mode }
  /** The app as the lens names it: "Hyperliquid", or "Hyperliquid …4f2a" with two accounts there. */
  name: string
  valueUsd: number | null
  freeUsd?: number | null
  asOf?: number
  /** Why its main action can't run now (the graph's words), or null. */
  blocked: Condition | null
  main: AppMain
  /** Its holdings' cards, in the order to show (positions, bets), each with its Home row. */
  holdings: Card[]
  /** Coins a wallet holds, as plain rows ("TON 12.4 · $68"). */
  coins?: string[]
  /** "Protect N without a stop": the action that adds them, when it can trade. */
  protect?: { count: number; card: string; action: string }
  /** Won bets waiting, in dollars: Claim comes first (it needs the owner's wallet, on the website). */
  claimUsd?: number
  /** Its spot swaps and moves (Hyperliquid spot ⇄ perps), when it has any. */
  swap?: string
  /**
   * Nothing free to trade with, but money on spot: the move that funds trading
   * ("Move USDT to futures"), first, before New trade.
   */
  fund?: { text: string; card: string; action: string }
  /** Its orders card (cancel actions), with how many orders. */
  orders?: { card: string; count: number }
  /** Its place on Home (the apps' own order). */
  rank: number
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * A reason said inside its own app, without the app's name: "Trading is off on
 * Hyperliquid" → "Trading is off", "Bybit can only read" → "Can only read".
 */
export function reasonHere(copy: string, venue: VenueId): string {
  const name = VENUES[venue].name
  const short = copy.replace(new RegExp(`\\s+on ${name}$`), '').replace(new RegExp(`^${name}\\s+`), '')
  return short.charAt(0).toUpperCase() + short.slice(1)
}

/** The why behind a reason, and where to fix it ("Enable trading on the website"). */
function whyLines(blocked: Condition): string[] {
  return [blocked.copy, blocked.fixCopy ? `${blocked.fixCopy} on the website` : (blocked.noFix ?? '')].filter(
    Boolean,
  )
}

/** "3 positions", "4 bets", "5 coins", "Nothing open". */
function holds(input: AppHomeInput): string {
  const n = input.holdings.length
  if (input.main.kind === 'bet') return n ? plural(n, 'bet') : 'No bets'
  if (input.main.kind === 'wallet' || input.main.kind === 'spot')
    return input.coins?.length ? plural(input.coins.length, 'coin') : 'No coins'
  return n ? plural(n, 'position') : 'Nothing open'
}

/** The first row: why it can't act (Tap says where to fix it), or the way to start. */
function firstRows(input: AppHomeInput): CardEntry[] {
  const { conn, main } = input
  const rows: CardEntry[] = []
  if (input.claimUsd && input.claimUsd > 0)
    rows.push({
      id: `claim:${conn.id}`,
      text: `Claim ${formatUsd(input.claimUsd)}`,
      needs: true,
      go: {
        to: 'say',
        title: 'Claim',
        lines: [
          `${formatUsd(input.claimUsd)} won on ${input.name}`,
          'Claim it on the website',
          'It needs your own wallet',
        ],
      },
    })
  if (input.blocked) {
    rows.push({
      id: `off:${conn.id}`,
      text: reasonHere(input.blocked.copy, conn.venue),
      needs: true,
      go: { to: 'say', title: input.name, lines: whyLines(input.blocked) },
    })
    return rows
  }
  if (input.fund)
    rows.push({
      id: `fund:${conn.id}`,
      text: input.fund.text,
      needs: true,
      go: { to: 'action', card: input.fund.card, action: input.fund.action },
    })
  switch (main.kind) {
    case 'trade':
      rows.push({
        id: `new:${conn.id}`,
        text: 'New trade',
        go: main.picks.length
          ? { to: 'pick', title: 'New trade', ids: main.picks }
          : { to: 'say', title: 'New trade', lines: ['No prices here yet', 'Try again in a moment'] },
      })
      break
    case 'bet':
      rows.push({
        id: `new:${conn.id}`,
        text: 'New bet',
        go: main.picks.length
          ? { to: 'pick', title: 'New bet', ids: main.picks }
          : {
              to: 'say',
              title: 'New bet',
              lines: ['Watch a market on the website', 'It shows here to bet on'],
            },
      })
      break
    case 'wallet':
      rows.push({
        id: `send:${conn.id}`,
        text: 'Send or swap',
        go: main.card
          ? { to: 'card', id: main.card }
          : {
              to: 'say',
              title: 'Send or swap',
              lines: ['Reading this wallet', 'Its coins show here in a moment'],
            },
      })
      break
    case 'spot':
      rows.push({
        id: `spot:${conn.id}`,
        text: 'Buy or sell',
        go: main.card
          ? { to: 'card', id: main.card }
          : {
              to: 'say',
              title: 'Buy or sell',
              lines: ['Nothing to buy or sell with yet', 'Add cash on Coinbase'],
            },
      })
      break
  }
  return rows
}

export function appCard(input: AppHomeInput): Card {
  const { conn } = input
  const value = input.valueUsd === null ? null : formatUsd(input.valueUsd)
  const entries: CardEntry[] = [
    ...firstRows(input),
    ...(input.protect && input.protect.count > 0 && !input.blocked
      ? [
          {
            id: `protect:${conn.id}`,
            text: `Protect ${input.protect.count} without a stop`,
            needs: true,
            go: { to: 'action' as const, card: input.protect.card, action: input.protect.action },
          },
        ]
      : []),
    ...input.holdings.map(
      (card): CardEntry => ({
        id: card.id,
        text: card.row?.text ?? card.title,
        ...(card.row?.needs ? { needs: true } : {}),
        go: { to: 'card', id: card.id },
      }),
    ),
    ...(input.coins ?? []).map((text, i): CardEntry => ({ id: `coin:${conn.id}:${i}`, text })),
    ...(input.swap && !input.blocked
      ? [{ id: `swap:${conn.id}`, text: 'Swap or move', go: { to: 'card' as const, id: input.swap } }]
      : []),
    ...(input.orders && input.orders.count > 0
      ? [
          {
            id: `orders:${conn.id}`,
            text: `Orders (${input.orders.count})`,
            go: { to: 'card' as const, id: input.orders.card },
          },
        ]
      : []),
    { id: `history:${conn.id}`, text: 'History', go: { to: 'history', app: conn.id } },
  ]
  const free = typeof input.freeUsd === 'number' ? `${formatUsd(input.freeUsd)} free` : null
  const what = holds(input)
  const needs = entries.some((e) => e.needs)
  return {
    id: `app:${conn.id}`,
    kind: 'app',
    title: input.name,
    mode: conn.mode,
    ...(input.asOf ? { asOf: input.asOf } : {}),
    ...(value ? { stat: value } : {}),
    ...(input.blocked ? { off: reasonHere(input.blocked.copy, conn.venue).slice(0, 40) } : {}),
    app: conn.id,
    body: [
      { text: [value ? `${value} total` : null, free].filter(Boolean).join(DOT) || what, tone: 'bright' },
      { text: what, tone: 'normal' },
    ],
    row: {
      // "Hyperliquid · $2.44M · 3 positions"; one that can't act says so in place of what it holds.
      text: [
        input.name,
        input.valueUsd === null ? null : compactUsd(input.valueUsd),
        input.blocked ? reasonHere(input.blocked.copy, conn.venue) : (input.fund?.text ?? what),
      ]
        .filter(Boolean)
        .join(DOT),
      ...(needs ? { needs: true } : {}),
      rank: input.rank,
    },
    entries,
    actions: [],
  }
}
