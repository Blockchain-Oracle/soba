import { APP, type Card, GLYPH, type Mode } from '@soba/core'
import { env } from '../env'
import { DEMO_EXIT_ACTION } from './setup'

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

export function sessionCard(user: DeckUser, connectedApps: number): Card {
  if (connectedApps === 0) {
    return {
      id: 'session',
      kind: 'session',
      title: APP.name,
      body: [
        { text: `Hi ${user.firstName}`, tone: 'bright' },
        { text: 'No apps connected yet', tone: 'normal' },
        { text: `Connect one at ${env.WEB_DISPLAY_HOST}`, tone: 'dim' },
      ],
      actions: [],
    }
  }
  return {
    id: 'session',
    kind: 'session',
    title: APP.name,
    body: [{ text: `${connectedApps} apps connected`, tone: 'normal' }],
    actions: [],
  }
}

/** Every app the user connected is in the other mode: say so instead of "no apps". */
export function otherModeCard(user: DeckUser, mode: Mode, otherApps: number): Card {
  const here = mode === 'live' ? 'Live' : 'Practice'
  const there = mode === 'live' ? 'Practice' : 'Live'
  return {
    id: 'session',
    kind: 'session',
    title: APP.name,
    mode,
    body: [
      { text: `Hi ${user.firstName}`, tone: 'bright' },
      { text: `No ${here} apps connected`, tone: 'normal' },
      { text: `${otherApps} in ${there} ${GLYPH.dot} switch at ${env.WEB_DISPLAY_HOST}`, tone: 'dim' },
    ],
    actions: [],
  }
}

/** The last card of the public demo: what this is, and the way out to linking your own. */
export function demoCard(): Card {
  return {
    id: 'demo',
    kind: 'notice',
    title: 'Live demo',
    body: [
      { text: 'Real public accounts, read-only', tone: 'normal' },
      { text: `Yours: link at ${env.WEB_DISPLAY_HOST}`, tone: 'dim' },
    ],
    actions: [
      {
        id: DEMO_EXIT_ACTION,
        label: 'Link your own glasses',
        confirm: [
          { text: 'Leave the demo?', tone: 'bright' },
          { text: "You'll get a code to link", tone: 'dim' },
        ],
      },
    ],
  }
}

export function howToCard(): Card {
  return {
    id: 'how-to',
    kind: 'notice',
    title: 'How to use',
    body: [
      { text: `Swipe ${GLYPH.up}${GLYPH.down} to move between cards`, tone: 'normal' },
      { text: 'Tap for actions, tap again to confirm', tone: 'normal' },
      { text: 'Double-tap goes back', tone: 'normal' },
      { text: 'Tap then hold for the menu', tone: 'dim' },
    ],
    actions: [],
  }
}

export function deviceCard(user: DeckUser): Card {
  const since = user.linkedSince.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return {
    id: 'device',
    kind: 'notice',
    title: 'These glasses',
    body: [
      { text: `Linked to ${user.email}`, tone: 'normal' },
      { text: `Since ${since}`, tone: 'dim' },
    ],
    actions: [
      {
        id: 'device.unlink',
        label: 'Unlink these glasses',
        confirm: [
          { text: 'Unlink these glasses?', tone: 'bright' },
          { text: "You'll need a new code to link again", tone: 'dim' },
        ],
      },
    ],
  }
}

export function buildDeck(user: DeckUser, connectedApps = 0): Card[] {
  return [sessionCard(user, connectedApps), howToCard(), deviceCard(user)]
}

/** Receipt shown on the glasses after an action. */
export function receiptCard(input: { title: string; lines: string[]; ok: boolean }): Card {
  return {
    id: `receipt-${Date.now()}`,
    kind: 'receipt',
    title: input.title,
    body: input.lines.slice(0, 4).map((text, i) => ({ text, tone: i === 0 ? 'bright' : 'normal' })),
    hint: input.ok ? '' : 'tap to go back',
    actions: [],
  }
}
