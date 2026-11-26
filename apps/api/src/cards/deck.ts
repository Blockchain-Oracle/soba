import { type Card, DEMO_EXIT_ACTION, GLYPH, type Mode } from '@soba/core'
import { charWrap, lensSafe } from '@soba/glass-format'
import { env } from '../env'

/**
 * The deck a linked user sees. Index 0 is always the session card. Venue cards
 * (positions, predictions, wallets) are inserted between the session card and
 * the device card as connections land (S03+).
 */

export interface DeckUser {
  firstName: string
  email: string
  linkedSince: Date
  /** The glasses' time zone (IANA), for clock times on the lens. */
  timeZone?: string
}

export function sessionCard(_user: DeckUser, connectedApps: number): Card {
  // Empty Home (final spec): what's true, and the one thing to do about it.
  return {
    id: 'session',
    kind: 'session',
    title: 'All accounts',
    body:
      connectedApps === 0
        ? [
            { text: 'No open positions', tone: 'bright' },
            { text: 'Connect accounts on your phone', tone: 'normal' },
          ]
        : [{ text: `${connectedApps} apps connected`, tone: 'normal' }],
    actions: [],
  }
}

/** Every app the user connected is in the other mode: say so instead of "no apps". */
export function otherModeCard(_user: DeckUser, mode: Mode, otherApps: number): Card {
  const here = mode === 'live' ? 'Mainnet' : 'Testnet'
  const there = mode === 'live' ? 'Testnet' : 'Mainnet'
  return {
    id: 'session',
    kind: 'session',
    title: 'All accounts',
    mode,
    body: [
      { text: `No ${here} accounts connected`, tone: 'bright' },
      { text: `${otherApps} on ${there}: switch on your phone`, tone: 'normal' },
    ],
    actions: [],
  }
}

/** The last card of the public demo: what this is, and the way out to linking your own. */
export function demoCard(): Card {
  return {
    id: 'demo',
    kind: 'notice',
    title: 'Public accounts',
    hint: 'Tap: link my glasses · Double-tap: back',
    body: [
      { text: 'Real public accounts, read-only', tone: 'normal' },
      { text: `Yours: link at ${env.WEB_DISPLAY_HOST}/link`, tone: 'dim' },
    ],
    actions: [
      {
        id: DEMO_EXIT_ACTION,
        label: 'Link your own glasses',
        verb: 'leave demo',
        confirm: [
          { text: 'Leave the demo?', tone: 'bright' },
          { text: 'You get a code to link your own', tone: 'normal' },
        ],
      },
    ],
  }
}

/** More → Glasses: who these glasses belong to. Unlinking is on the phone page (final spec, "System menu"). */
export function deviceCard(user: DeckUser): Card {
  const since = user.linkedSince.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return {
    id: 'device',
    kind: 'notice',
    title: 'Glasses',
    body: [
      { text: `Linked to ${user.email}`, tone: 'normal' },
      { text: `Since ${since}`, tone: 'dim' },
      { text: 'Unlink on the phone page', tone: 'dim' },
    ],
    actions: [],
  }
}

export function buildDeck(user: DeckUser, connectedApps = 0): Card[] {
  return [sessionCard(user, connectedApps), deviceCard(user)]
}

/** Days before Sōba's Hyperliquid approval runs out that the lens starts saying so. */
export const AGENT_EXPIRY_WARN_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Hyperliquid approvals last 180 days. Two weeks before the end the lens says
 * so (re-approving is a wallet signature on the website); after it, trading
 * from Sōba has stopped and the card says that instead.
 */
export function agentExpiryCard(input: {
  connectionId: string
  mode: Mode
  validUntil: number
  now?: number
}): Card | null {
  const left = input.validUntil - (input.now ?? Date.now())
  if (left > AGENT_EXPIRY_WARN_DAYS * DAY_MS) return null
  const days = Math.max(0, Math.ceil(left / DAY_MS))
  return {
    id: `agent-expiry:${input.connectionId}`,
    kind: 'notice',
    title: 'Hyperliquid',
    mode: input.mode,
    // On Home, so it can't be missed: trading from Sōba stops when it runs out.
    row: {
      text: left <= 0 ? 'Hyperliquid · approval expired' : `Hyperliquid · approval ends ${days}d`,
      needs: true,
      rank: left <= 0 ? 0 : 22,
    },
    body:
      left <= 0
        ? [
            { text: 'Sōba’s approval has run out', tone: 'bright' },
            { text: 'Trading from Sōba is off', tone: 'normal' },
            { text: 'Approve again in Apps', tone: 'dim' },
          ]
        : [
            { text: `Sōba’s approval ends in ${days} day${days === 1 ? '' : 's'}`, tone: 'bright' },
            { text: 'Approve again in Apps to keep trading', tone: 'dim' },
          ],
    actions: [],
  }
}

/** A Result's status word, right of its header (final spec, "Result, per outcome"). */
export type ResultStatus =
  | 'Done'
  | 'Partly done'
  | 'Accepted'
  | 'Waiting'
  | 'Not sent'
  | 'Rejected'
  | 'Unknown'
  | 'Skipped'

/**
 * The Result after an action (final spec): "Result NEAR · TEST" with its
 * status on the right, up to three lines of what happened, and whether it's
 * saved in Activity (Tap opens that record). It stays until the wearer leaves.
 */
export function resultCard(input: {
  target: string
  mode?: Mode
  status: ResultStatus
  lines: string[]
  /** The Activity record, when it's saved. */
  record?: string
  /** Saving it failed: say so instead of claiming it's in Activity. */
  unsaved?: boolean
}): Card {
  // Every line within the lens's 40 characters: long words wrap onto the next line, never cut.
  const all = input.lines.filter(Boolean).flatMap((line) => charWrap(line))
  const stated = input.record ? 'Saved in Activity' : input.unsaved ? 'History not confirmed' : ''
  // A fourth fact (what's left) shares the last line with the saved line when both fit:
  // "315 NEAR left · saved in Activity".
  const shared =
    all[3] && stated ? `${all[3]} ${GLYPH.dot} ${stated.charAt(0).toLowerCase()}${stated.slice(1)}` : ''
  const saved = shared && lensSafe(shared).length <= 40 ? shared : stated
  const lines = all.slice(0, saved ? 3 : 4)
  return {
    id: `result-${Date.now()}`,
    kind: 'receipt',
    title: `Result ${input.target}`,
    mode: input.mode,
    status: input.status,
    body: [...lines, saved].filter(Boolean).map((text, i) => ({
      text,
      tone: i === 0 ? 'bright' : text === saved ? 'dim' : 'normal',
    })),
    actions: [],
    ...(input.record ? { record: input.record } : {}),
  }
}

/** A short status card that isn't an action's Result (unlinked from the website). */
export function receiptCard(input: { title: string; lines: string[]; ok: boolean; pending?: boolean }): Card {
  return resultCard({
    target: input.title,
    status: !input.ok ? 'Not sent' : input.pending ? 'Waiting' : 'Done',
    lines: input.lines,
  })
}
