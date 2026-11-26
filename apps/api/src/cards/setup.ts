import type { Card } from '@soba/core'
import { APP, PAIRING } from '@soba/core'

const CODE_MINUTES = Math.round(PAIRING.codeTtlMs / 60_000)

/** Action ids the gateway handles itself (not venue actions). */
export const SETUP_DEMO_ACTION = 'setup.demo'
export const DEMO_EXIT_ACTION = 'demo.exit'

/** First-run card. Store review: the glasses must never be blank, they must say what to do next. */
export function setupCard(input: { displayHost: string; userCode?: string }): Card {
  const body: Card['body'] = [{ text: `Link at ${input.displayHost}`, tone: 'normal' }]
  if (input.userCode) {
    body.push({ text: `code ${formatUserCode(input.userCode)}`, tone: 'bright' })
    // Codes renew on their own when they expire, so the lens never shows a dead one.
    body.push({ text: `A new code comes every ${CODE_MINUTES} min`, tone: 'dim' })
  } else {
    body.push({ text: 'Getting your code...', tone: 'dim' })
  }
  return {
    id: 'setup',
    kind: 'setup',
    title: APP.name,
    body,
    hint: 'Tap: demo · Double-tap: exit',
    actions: [
      {
        id: SETUP_DEMO_ACTION,
        label: 'Try the live demo',
        verb: 'open demo',
        confirm: [
          { text: 'Open the live demo?', tone: 'bright' },
          { text: 'Real public accounts, read-only', tone: 'normal' },
        ],
      },
    ],
  }
}

/** "ABCD1234" → "ABCD 1234" so it reads easily on the lens. */
export function formatUserCode(code: string): string {
  const clean = code.replace(/[^A-Z0-9]/gi, '').toUpperCase()
  const half = Math.ceil(clean.length / 2)
  return `${clean.slice(0, half)} ${clean.slice(half)}`.trim()
}
