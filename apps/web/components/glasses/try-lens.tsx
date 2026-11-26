'use client'

import type { Card, Gesture } from '@soba/core'
import { Navigator } from '@soba/glass-format/navigator'
import { ChevronDown, ChevronUp, Mic, Undo2 } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { API_ORIGIN } from '@/lib/config'
import { cn } from '@/lib/utils'

/** Things to say that the demo account can answer. */
const PHRASES = ['How’s my PnL?', 'What’s BTC at?', 'What’s my biggest position?']

/** How long "Listening…" shows the words before Sōba starts thinking (a spoken phrase takes about this). */
const LISTEN_MS = 900
/** How long a pretend send takes before its receipt. */
const SEND_MS = 900
/** The demo deck refreshes this often (the account is real and keeps trading; cards go STALE after 15 s). */
const DECK_REFRESH_MS = 5_000

const card = (id: string, kind: Card['kind'], lines: string[], more: Partial<Card> = {}): Card => ({
  id,
  kind,
  title: 'Ask Sōba',
  body: lines.slice(0, 4).map((text, i) => ({ text, tone: i === 0 ? 'bright' : 'normal' })),
  actions: [],
  ...more,
})

/** The label of an action on the deck, for the pretend receipt. */
function actionLabel(deck: Card[], cardId: string, actionId: string): string {
  for (const c of deck) {
    if (c.id !== cardId) continue
    for (const a of c.actions) {
      if (a.id === actionId) return a.label
      const v = a.variants?.find((x) => x.id === actionId)
      if (v) return v.label
    }
  }
  return 'That action'
}

/**
 * Your glasses, playable: the lens runs the same navigator as the G2 plugin
 * (shared from glass-format) on the live demo account. Swipe through cards,
 * tap into actions and their read-back, double-tap back, or "say" a question
 * that the demo's real Ask answers. Sending is the one thing it won't do: the
 * read-back ends in a receipt that says nothing was sent.
 */
export function TryLens({ className, phrases = PHRASES }: { className?: string; phrases?: string[] }) {
  const [, redraw] = useState(0)
  const deck = useRef<Card[]>([])
  const nav = useRef<Navigator | null>(null)
  if (!nav.current) {
    nav.current = new Navigator({
      act: (cardId, actionId, requestId) => {
        const label = actionLabel(deck.current, cardId, actionId)
        setTimeout(
          () =>
            nav.current?.actFinished(
              requestId,
              // The Result, as the lens words it: nothing goes out from the demo.
              card(
                `try-receipt-${requestId}`,
                'receipt',
                ['Not sent', label, 'Your glasses send it for real'],
                {
                  title: 'Result demo',
                  status: 'Not sent',
                },
              ),
            ),
          SEND_MS,
        )
        return true
      },
      // Double-tap on Home exits on the glasses; here it just stays home.
      exit: () => nav.current?.goHome(),
      changed: () => redraw((n) => n + 1),
    })
  }
  const [loading, setLoading] = useState(true)
  // Every render is on screen at once here: a frame's one-second guard starts now, as on the glasses.
  useEffect(() => {
    nav.current?.drawn()
  })

  useEffect(() => {
    let stopped = false
    const load = async () => {
      try {
        const response = await fetch(`${API_ORIGIN}/api/demo/deck?try=1`)
        if (!response.ok) return
        const data = (await response.json()) as { cards: Card[] }
        if (stopped || data.cards.length === 0) return
        deck.current = data.cards
        nav.current?.setDeck(data.cards)
      } finally {
        if (!stopped) setLoading(false)
      }
    }
    void load()
    const timer = setInterval(() => void load(), DECK_REFRESH_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [])

  const gesture = (g: Gesture) => nav.current?.gesture(g)

  const say = async (text: string) => {
    const n = nav.current
    if (!n?.canTalk) return
    n.voiceStart('tap')
    n.voiceHeard('listening', text)
    await new Promise((r) => setTimeout(r, LISTEN_MS))
    n.voiceHeard('thinking')
    let lines: string[]
    try {
      const response = await fetch(`${API_ORIGIN}/api/demo/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const data = (await response.json()) as { reply?: { lines: string[] }; error?: string }
      lines = response.ok && data.reply ? data.reply.lines : [data.error ?? 'Try that again']
    } catch {
      lines = ['Sōba can’t be reached', 'Try again in a moment']
    }
    n.showInterrupt(card(`try-answer-${Date.now()}`, 'notice', lines), { voice: true })
  }

  // The keyboard is the temple: arrows swipe, Enter taps, Escape double-taps.
  const onKey = (e: KeyboardEvent) => {
    const g: Gesture | null =
      e.key === 'ArrowDown'
        ? 'down'
        : e.key === 'ArrowUp'
          ? 'up'
          : e.key === 'Enter'
            ? 'tap'
            : e.key === 'Escape'
              ? 'double'
              : null
    if (!g) return
    e.preventDefault()
    gesture(g)
  }

  const view = nav.current.view({ now: Date.now(), connected: true, pictures: true })
  const pad =
    'grid h-10 place-items-center rounded-md bg-white/8 px-3 text-sm font-medium text-on-stage transition-colors hover:bg-white/14 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-lens'

  return (
    <div className={cn('flex flex-col gap-3 rounded-lg p-3 [background:var(--soba-stage)]', className)}>
      {/* The lens takes the keyboard the way the temple takes a finger. */}
      <div
        role="application"
        aria-roledescription="glasses"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: an application region takes the keyboard (arrows swipe, Enter taps)
        tabIndex={0}
        onKeyDown={onKey}
        aria-label="Glasses display. Arrow keys swipe, Enter taps, Escape goes back."
        className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-lens/60"
      >
        <Lens
          view={view}
          empty={loading ? ['Loading the demo account…'] : ['The demo is resting', 'Try again soon']}
          bare
        />
      </div>

      {/* The temple: what a finger does on the G2. */}
      <fieldset className="m-0 grid grid-cols-4 gap-2 border-0 p-0" aria-label="Touch the temple">
        <button
          type="button"
          className={pad}
          onClick={() => gesture('up')}
          aria-label="Swipe up: previous card"
        >
          <ChevronUp className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          className={pad}
          onClick={() => gesture('down')}
          aria-label="Swipe down: next card"
        >
          <ChevronDown className="size-4" aria-hidden />
        </button>
        <button type="button" className={pad} onClick={() => gesture('tap')}>
          Tap
        </button>
        <button type="button" className={pad} onClick={() => gesture('double')} aria-label="Double-tap: back">
          <Undo2 className="size-4" aria-hidden />
        </button>
      </fieldset>

      <fieldset className="m-0 flex flex-wrap items-center gap-2 border-0 p-0" aria-label="Say something">
        <Mic className="size-4 text-on-stage-dim" aria-hidden />
        {phrases.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void say(p)}
            className="rounded-full bg-white/8 px-3 py-1.5 text-xs text-on-stage transition-colors hover:bg-white/14"
          >
            “{p}”
          </button>
        ))}
      </fieldset>
    </div>
  )
}
