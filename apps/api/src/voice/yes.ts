/**
 * A spoken "yes" to the read-back on the lens (plan R5-7): the whole
 * utterance is one short affirmation. Anything longer ("yes, close half my
 * SOL") is a new command and goes to the reader as usual. The lens, never the
 * server, then sends after a 5-second cancellable bar.
 */
const YES = new Set([
  'yes',
  'yeah',
  'yep',
  'yup',
  'ok',
  'okay',
  'sure',
  'confirm',
  'confirmed',
  'approve',
  'approved',
  'do it',
  'send',
  'send it',
  'go',
  'go ahead',
  'yes send it',
  'yes do it',
  'yes go ahead',
  'yes confirm',
])

export function isSpokenYes(heard: string): boolean {
  const words = heard
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\b(please|now)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return YES.has(words)
}
