'use client'

import { type Card, GLYPH, type GlassView } from '@soba/core'
import { actionsView, bar, cardView, confirmView, sendingView } from '@soba/glass-format'
import { useEffect, useState } from 'react'

/**
 * A scripted session on Hyperliquid Testnet, rendered by the same formatter the
 * glasses use, so the landing page shows real lens output rather than a mock-up.
 */

const now = () => Date.now()

function sessionCard(pnl: string, positions: number, t: number): Card {
  return {
    id: 'session',
    kind: 'session',
    title: 'Sōba',
    mode: 'test',
    asOf: t - 2_000,
    body: [
      { text: `${pnl} open ${GLYPH.dot} ${positions} positions`, tone: 'bright' },
      { text: 'ETH liq 14% away', tone: 'normal' },
      { text: '$48,210 across 3 apps', tone: 'dim' },
    ],
    actions: [],
  }
}

function positionCard(t: number): Card {
  return {
    id: 'pos',
    kind: 'position',
    title: 'Hyperliquid',
    mode: 'test',
    asOf: t,
    body: [
      { text: `ETH long 5x  ${GLYPH.up}2.1%`, tone: 'bright' },
      { text: `+$412.80 ${GLYPH.dot} 2.4 ETH`, tone: 'normal' },
      { text: `liq 14% away ${bar(0.35, 8)}`, tone: 'normal' },
      { text: `entry 3,050 ${GLYPH.dot} mark 3,114`, tone: 'dim' },
    ],
    actions: [
      { id: 'c25', label: 'Close 25%', confirm: [] },
      {
        id: 'c50',
        label: 'Close 50%',
        confirm: [
          { text: 'Close 50% of ETH long 5x', tone: 'bright' },
          { text: '1.2 ETH at market, ~3,114', tone: 'normal' },
          { text: `Hyperliquid ${GLYPH.dot} Testnet`, tone: 'dim' },
        ],
      },
      { id: 'c100', label: 'Close all', confirm: [] },
      { id: 'stop', label: 'Set stop 2% away', confirm: [] },
    ],
  }
}

const receipt: Card = {
  id: 'receipt',
  kind: 'receipt',
  title: 'Hyperliquid',
  mode: 'test',
  body: [
    { text: 'Closed 1.2 ETH', tone: 'bright' },
    { text: 'at 3,113.6', tone: 'normal' },
    { text: `+$206.40 booked ${GLYPH.dot} 1.2 ETH left`, tone: 'dim' },
  ],
  hint: '',
  actions: [],
}

export interface DemoStep {
  view: GlassView
  /** What the wearer just did, for the gesture legend. */
  gesture: 'glance' | 'swipe' | 'tap' | 'scroll' | 'confirm' | 'sending' | 'done'
  caption: string
  ms: number
}

function script(): DemoStep[] {
  const t = now()
  const ctx = { now: t, connected: true }
  const position = positionCard(t)
  const close50 = position.actions[1]!
  return [
    {
      view: cardView(sessionCard('+$1,284', 4, t), ctx, '1/6'),
      gesture: 'glance',
      caption: 'Glance: the session in one line',
      ms: 2800,
    },
    {
      view: cardView(position, ctx, '2/6'),
      gesture: 'swipe',
      caption: 'Swipe: your riskiest position first',
      ms: 2800,
    },
    {
      view: actionsView(position, 0, ctx),
      gesture: 'tap',
      caption: 'Tap: preset actions, no typing',
      ms: 1100,
    },
    { view: actionsView(position, 1, ctx), gesture: 'scroll', caption: 'Scroll the ring to pick', ms: 1500 },
    {
      view: confirmView(position, close50, ctx),
      gesture: 'confirm',
      caption: 'Read-back: nothing is sent until you tap',
      ms: 2800,
    },
    {
      view: sendingView(position, close50, ctx),
      gesture: 'sending',
      caption: 'Sending to Hyperliquid…',
      ms: 1000,
    },
    { view: cardView(receipt, ctx), gesture: 'done', caption: 'The venue’s own receipt', ms: 2800 },
    {
      view: cardView(sessionCard('+$1,078', 4, t), ctx, '1/6'),
      gesture: 'glance',
      caption: 'Back to the session',
      ms: 2400,
    },
  ]
}

function alertCard(t: number): Card {
  return {
    id: 'alert',
    kind: 'alert',
    title: 'Bybit',
    mode: 'test',
    asOf: t,
    body: [
      { text: `SOL short 10x liq 6% away`, tone: 'bright' },
      { text: `${bar(0.15, 8)} mark 188.40`, tone: 'normal' },
      { text: 'Add margin or set a stop', tone: 'dim' },
    ],
    hint: 'tap for actions',
    actions: [],
  }
}

/** Fixed frames for static illustrations (same formatter, no animation). */
export function demoFrames() {
  const t = now()
  const ctx = { now: t, connected: true }
  const position = positionCard(t)
  const close50 = position.actions[1]!
  return {
    session: cardView(sessionCard('+$1,284', 4, t), ctx, '1/6'),
    position: cardView(position, ctx, '2/6'),
    alert: cardView(alertCard(t), ctx),
    actions: actionsView(position, 1, ctx),
    confirm: confirmView(position, close50, ctx),
    sending: sendingView(position, close50, ctx),
    receipt: cardView(receipt, ctx),
  }
}

/** Plays the scripted session in a loop. Pauses on reduced motion (shows step 1). */
export function useDemoSession(): DemoStep & { index: number; total: number } {
  const [steps] = useState(script)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % steps.length), steps[index]!.ms)
    return () => clearTimeout(timer)
  }, [index, steps])

  return { ...steps[index]!, index, total: steps.length }
}
