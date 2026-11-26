import type { ActivityDto } from '@/lib/api'
import type { ShortcutsDto } from '@/lib/queries'

/**
 * The sandbox's four guided stories (plan R5-6 S4). Each step ticks from
 * something real: the "what if" handle the visitor moved, a row in Activity
 * (the same feed the app and the lens read), or a shortcut they made. The page
 * never guesses that a step happened.
 */

export type Coin = 'BTC' | 'ETH' | 'SOL'

/** What the page lights up for a step: a control on the temple, the menu, the chart, the phone. */
export type Cue = 'up' | 'down' | 'tap' | 'double' | 'long' | 'menu' | 'chart' | 'phone'

export interface Signals {
  offsets: Partial<Record<Coin, number>>
  /** Newest first. */
  activity: ActivityDto[]
  shortcuts: ShortcutsDto['items'] | undefined
}

export interface StoryStep {
  text: string
  cue?: Cue
  done: (s: Signals) => boolean
}

export interface Story {
  id: string
  title: string
  /** One line: what this story shows. */
  blurb: string
  coin: Coin
  steps: StoryStep[]
}

const action = (row: ActivityDto) =>
  (row.detail.action ?? null) as { instrument?: string; kind?: string } | null
const done = (row: ActivityDto) => row.status === 'done'
const on = (row: ActivityDto, coin: Coin) => action(row)?.instrument === coin

/** Shortcuts the visitor made (not the starter alerts every account gets). */
const made = (s: Signals) =>
  new Set((s.shortcuts ?? []).filter((x) => x.source !== 'starter').map((x) => x.id))

export const STORIES: Story[] = [
  {
    id: 'rescue',
    title: 'Rescue a position',
    blurb: 'Your BTC long is one bad hour from liquidation.',
    coin: 'BTC',
    steps: [
      {
        text: 'Drag BTC 4% lower on the chart',
        cue: 'chart',
        done: (s) => (s.offsets.BTC ?? 0) <= -0.035,
      },
      {
        text: 'The liquidation alert lands on your lens',
        done: (s) =>
          s.activity.some(
            (r) => r.kind === 'shortcut' && r.detail.name === 'Near liquidation' && r.summary.includes('BTC'),
          ),
      },
      {
        text: 'Open BTC, swipe down to Add $250 margin, tap twice to send',
        cue: 'tap',
        done: (s) =>
          s.activity.some((r) => (r.kind === 'margin' || r.kind === 'close') && on(r, 'BTC') && done(r)),
      },
    ],
  },
  {
    id: 'lock',
    title: 'Lock in a win',
    blurb: 'Your ETH short is up 20% with no stop.',
    coin: 'ETH',
    steps: [
      {
        text: 'Open the menu, pick Add entry stops, tap to send',
        cue: 'menu',
        done: (s) => s.activity.some((r) => r.kind === 'stop' && on(r, 'ETH') && done(r)),
      },
      {
        text: 'Double-tap back, then drag ETH up 5%: the stop closes it at entry',
        cue: 'chart',
        done: (s) =>
          s.activity.some(
            (r) =>
              r.kind === 'fill' &&
              r.detail.trigger === 'stop' &&
              (r.detail.fill as { market?: string } | undefined)?.market === 'ETH',
          ),
      },
    ],
  },
  {
    id: 'say',
    title: 'Say it',
    blurb: 'Hands busy? Talk to your glasses.',
    coin: 'SOL',
    steps: [
      {
        text: 'Hold the temple and type: close half my SOL',
        cue: 'long',
        done: (s) => s.activity.some((r) => r.detail.via === 'voice'),
      },
      {
        text: 'Read it back on the lens, tap to send',
        cue: 'tap',
        done: (s) => s.activity.some((r) => r.detail.via === 'voice' && done(r)),
      },
    ],
  },
  {
    id: 'shortcut',
    title: 'Make a shortcut',
    blurb: 'Sōba watches for you, glasses on or off.',
    // BTC: the one position every story keeps (the others can close along the way).
    coin: 'BTC',
    steps: [
      {
        text: 'On the phone, add the Sudden move shortcut',
        cue: 'phone',
        done: (s) => made(s).size > 0,
      },
      {
        text: 'Drag BTC 3% either way: your shortcut fires on the lens',
        cue: 'chart',
        done: (s) => {
          const mine = made(s)
          return s.activity.some((r) => r.kind === 'shortcut' && mine.has(String(r.detail.shortcutId ?? '')))
        },
      },
    ],
  },
]

/** How far a story has got: the steps done, in order (a later step never ticks before an earlier one). */
export function progress(story: Story, signals: Signals): { done: number; complete: boolean } {
  let count = 0
  for (const step of story.steps) {
    if (!step.done(signals)) break
    count += 1
  }
  return { done: count, complete: count === story.steps.length }
}
