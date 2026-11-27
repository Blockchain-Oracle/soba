import type { Card } from '@soba/core'
import { APP, PAIRING, SETUP_TRY_ACTION } from '@soba/core'

const CODE_MINUTES = Math.round(PAIRING.codeTtlMs / 60_000)

/**
 * First-run card (`37-try-and-first-run.md` §4): the same two choices as every
 * surface. Link (yours): the code to confirm on the website. Try (ours): tap,
 * and Sōba lends these glasses its practice accounts, nothing to set up.
 * Store review: the glasses must never be blank, they must say what to do next.
 */
export function setupCard(input: { displayHost: string; userCode?: string }): Card {
  const body: Card['body'] = [
    {
      text: input.userCode
        ? `Link · ${input.displayHost}/link · ${formatUserCode(input.userCode)}`
        : 'Link · getting your code...',
      tone: 'bright',
    },
    { text: 'Try · tap · practice, no sign-up', tone: 'normal' },
  ]
  // Codes renew on their own when they expire, so the lens never shows a dead one.
  if (input.userCode) body.push({ text: `A new code every ${CODE_MINUTES} min`, tone: 'dim' })
  return {
    id: 'setup',
    kind: 'setup',
    title: APP.name,
    body,
    hint: 'Tap: try · Double-tap: exit',
    actions: [
      {
        id: SETUP_TRY_ACTION,
        label: 'Try Sōba',
        verb: 'try',
        confirm: [
          { text: 'Try Sōba?', tone: 'bright' },
          { text: 'Practice accounts Sōba lends you', tone: 'normal' },
        ],
      },
    ],
  }
}

/** "ABCD1234" → "ABCD 1234" so it reads easily on the lens. */
function formatUserCode(code: string): string {
  const clean = code.replace(/[^A-Z0-9]/gi, '').toUpperCase()
  const half = Math.ceil(clean.length / 2)
  return `${clean.slice(0, half)} ${clean.slice(half)}`.trim()
}
