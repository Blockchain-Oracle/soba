import type { Card } from '@soba/core'
import { APP } from '@soba/core'

/** First-run card. Store review: the glasses must never be blank, they must say what to do next. */
export function setupCard(input: { displayHost: string; userCode?: string }): Card {
  const body: Card['body'] = [{ text: `Link at ${input.displayHost}`, tone: 'normal' }]
  if (input.userCode) {
    body.push({ text: `code ${formatUserCode(input.userCode)}`, tone: 'bright' })
  } else {
    body.push({ text: 'Getting your code…', tone: 'dim' })
  }
  return {
    id: 'setup',
    kind: 'setup',
    title: APP.name,
    body,
    hint: 'double-tap to exit',
    actions: [],
  }
}

/** "ABCD1234" → "ABCD 1234" so it reads easily on the lens. */
export function formatUserCode(code: string): string {
  const clean = code.replace(/[^A-Z0-9]/gi, '').toUpperCase()
  const half = Math.ceil(clean.length / 2)
  return `${clean.slice(0, half)} ${clean.slice(half)}`.trim()
}
