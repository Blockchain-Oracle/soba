import { type Card, type CardEntry, GLYPH, type Mode } from '@soba/core'
import { formatUsd } from '@soba/glass-format'

/**
 * "Needs you" (`20-lens.md`): one row on Home, only when something is
 * urgent, opening a short list where every row goes straight to its fix.
 * Across apps, each row names its app. In order of harm:
 *
 *   positions close to liquidation with no stop before it → the position;
 *   shortcut proposals waiting for an answer (they run out in seconds) → its read-back;
 *   approvals or keys gone or ending → what to do;
 *   apps that can trade with positions that have no stop → Protect N;
 *   won bets → Claim (on the website: it needs the owner's wallet);
 *   calls waiting → the call.
 */

const DOT = ` ${GLYPH.dot} `

export interface NeedsInput {
  mode: Mode
  /** Positions inside the liquidation warning, no stop before it: card, words ("ETH short 16% from liquidation"), app. */
  risky: { card: string; text: string; app: string }[]
  /** Approvals or keys gone or ending: the notice card that says what to do, and its app. */
  logins: { card: string; text: string }[]
  /** Per app that can trade: its positions without a stop and the action that protects them. */
  unprotected: { app: string; count: number; card: string; action: string }[]
  /** Per app: won bets waiting, in dollars, and its Claim card when there is one. */
  claims: { app: string; usd: number; card?: string }[]
  /** Calls waiting for a copy: card and words. */
  calls: { card: string; text: string }[]
  /** Shortcut proposals waiting for Yes: card and words ("Shortcut · Close 50% of ETH"). */
  proposals?: { card: string; text: string }[]
}

export function needsCard(input: NeedsInput): Card | null {
  const entries: CardEntry[] = [
    ...input.risky.map((r) => ({
      id: `risk:${r.card}`,
      text: `${r.text}${DOT}${r.app}`,
      needs: true,
      go: { to: 'card' as const, id: r.card },
    })),
    ...(input.proposals ?? []).map((p) => ({
      id: `ask:${p.card}`,
      text: p.text,
      needs: true,
      go: { to: 'card' as const, id: p.card },
    })),
    ...input.logins.map((l) => ({
      id: l.card,
      text: l.text,
      needs: true,
      go: { to: 'card' as const, id: l.card },
    })),
    ...input.unprotected
      .filter((u) => u.count > 0)
      .map((u) => ({
        id: `protect:${u.card}`,
        text: `Protect ${u.count} without a stop${DOT}${u.app}`,
        go: { to: 'action' as const, card: u.card, action: u.action },
      })),
    ...input.claims
      .filter((c) => c.usd > 0)
      .map((c) => ({
        id: `claim:${c.app}`,
        text: `Claim ${formatUsd(c.usd)}${DOT}${c.app}`,
        go: c.card
          ? { to: 'card' as const, id: c.card }
          : {
              to: 'say' as const,
              title: 'Claim',
              lines: [
                `${formatUsd(c.usd)} won on ${c.app}`,
                'Claim it on the website',
                'It needs your own wallet',
              ],
            },
      })),
    ...input.calls.map((c) => ({ id: c.card, text: c.text, go: { to: 'card' as const, id: c.card } })),
  ]
  const first = entries[0]
  if (!first) return null
  return {
    id: 'needs',
    kind: 'needs',
    title: 'Needs you',
    mode: input.mode,
    body: entries.slice(0, 4).map((e) => ({ text: e.text, tone: e.needs ? 'bright' : 'normal' })),
    // Home's row says the most urgent one, without its app (the list names it): "Needs you · ETH short 5x · 16% from liquidation".
    row: { text: `Needs you${DOT}${input.risky[0]?.text ?? first.text}`, needs: true, rank: -1 },
    entries,
    actions: [],
  }
}
