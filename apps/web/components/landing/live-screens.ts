'use client'

import type { Card, CardAction, GlassView } from '@soba/core'
import { confirmView, type ViewContext } from '@soba/glass-format'
import { homeView } from '@soba/glass-format/screens'
import { useEffect, useMemo, useState } from 'react'
import { API_ORIGIN } from '@/lib/config'
import { useDemoFeed } from './demo-feed'

/**
 * The landing's lens screens, drawn by the same Lens 2.0 builders the glasses
 * use and fed with the live demo account (public Hyperliquid and Polymarket
 * accounts). The live socket's deck has no actions (the demo is read-only),
 * so the read-back takes the riskiest holding's real actions from the try-it
 * deck, read once. Nothing is ever sent from the landing.
 */

let rehearsal: Promise<Card[] | null> | null = null

/** The try-it deck (every action a trading account offers, read-only), fetched once per page. */
function readRehearsal(): Promise<Card[] | null> {
  rehearsal ??= fetch(`${API_ORIGIN}/api/demo/deck?try=1`)
    .then((response) => (response.ok ? (response.json() as Promise<{ cards: Card[] }>) : null))
    .then((data) => (data?.cards.length ? data.cards : null))
    .catch(() => null)
  return rehearsal
}

export function useRehearsalDeck(): Card[] | null {
  const [deck, setDeck] = useState<Card[] | null>(null)
  useEffect(() => {
    let stopped = false
    void readRehearsal().then((cards) => {
      if (!stopped && cards) setDeck(cards)
    })
    return () => {
      stopped = true
    }
  }, [])
  return deck
}

/** The deck's own moment, never the clock: server and browser draw the same text. */
export const deckContext = (cards: Card[]): ViewContext => ({
  now: cards.find((c) => c.kind === 'session')?.asOf ?? 0,
  connected: true,
  pictures: true,
})

/** The riskiest holding with its real actions, and its "Close 25%" (the read-back the landing shows). */
export function riskiestWithClose(
  cards: Card[],
  rehearsalDeck: Card[] | null,
): { card: Card; close: CardAction } | null {
  const risky = cards.find((c) => c.kind === 'position')
  const card = rehearsalDeck?.find((c) => c.id === risky?.id) ?? risky
  const close = card?.actions.find((a) => /^close 25%/i.test(a.label))
  return card && close ? { card, close } : null
}

/** Home, as the glasses show it now. */
export function useLiveHome(): GlassView | null {
  const { cards } = useDemoFeed()
  return useMemo(() => (cards.length ? homeView(cards, 0, deckContext(cards)) : null), [cards])
}

/** The read-back of closing a quarter of the riskiest holding: what, how much in dollars, P/L, where. */
export function useLiveReadBack(): GlassView | null {
  const { cards } = useDemoFeed()
  const deck = useRehearsalDeck()
  return useMemo(() => {
    const found = riskiestWithClose(cards, deck)
    return found ? confirmView(found.card, found.close, deckContext(cards)) : null
  }, [cards, deck])
}
