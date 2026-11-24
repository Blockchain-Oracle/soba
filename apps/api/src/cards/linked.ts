import type { Card } from '@soba/core'
import { APP } from '@soba/core'

/** Shown once the glasses are linked and no app is connected yet. */
export function linkedCard(input: { firstName: string; displayHost: string }): Card {
  return {
    id: 'linked',
    kind: 'linked',
    title: APP.name,
    body: [
      { text: `Linked · hi ${input.firstName}`, tone: 'bright' },
      { text: `Connect an app at ${input.displayHost}`, tone: 'normal' },
    ],
    hint: 'double-tap to exit',
    actions: [],
  }
}
