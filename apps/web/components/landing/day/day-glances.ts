'use client'

import type { Card, CardAction, GlassView } from '@soba/core'
import { cardView, confirmView, voiceView } from '@soba/glass-format'
import { alertView, detailView, homeEntries, homeView } from '@soba/glass-format/screens'
import { useMemo } from 'react'
import { useDemoFeed } from '../demo-feed'
import { deckContext, riskiestWithClose, useRehearsalDeck } from '../live-screens'
import { DAY, type GlanceKind } from './scenes'

/**
 * The lens at each step of the day (plan R5-5), drawn by the same Lens 2.0
 * builders the glasses use (Home, the proposal frame, the read-back, Detail),
 * fed with the live demo account: public Hyperliquid and Polymarket accounts.
 * Every number is real; nothing is ever sent from the landing.
 */
export function useDayGlances(): (GlassView | null)[] {
  const { cards } = useDemoFeed()
  const rehearsal = useRehearsalDeck()
  return useMemo(() => {
    const session = cards.find((c) => c.kind === 'session')
    const positions = cards.filter((c) => c.kind === 'position')
    const bet = cards.find((c) => c.kind === 'prediction')
    const ctx = deckContext(cards)
    // The riskiest holding (the deck is ordered by risk), with its real actions from the
    // try-it deck: the read-back the glasses would show for it.
    const risky = positions[0]
    const found = riskiestWithClose(cards, rehearsal)
    const withActions = found?.card
    const close = found?.close
    const detail = (card: Card | undefined) => {
      if (!card) return null
      const index = Math.max(0, positions.indexOf(card))
      return detailView(card, { index, count: Math.max(1, positions.length) }, ctx)
    }

    const byKind: Record<GlanceKind, () => GlassView | null> = {
      quiet: () => (session ? cardView(session, ctx) : null),
      home: () => (cards.length ? homeView(cards, 0, ctx) : null),
      alert: () =>
        withActions && close ? alertView(proposalFrame(withActions, close), 0, ctx) : detail(risky),
      result: () => (withActions && close ? confirmView(withActions, close, ctx) : detail(risky)),
      detail: () => detail(positions[1] ?? risky),
      voice: () =>
        voiceView(
          { phase: 'listening', text: bet ? 'buy ten more on that bet' : 'how is my P/L', how: 'hold' },
          ctx,
        ),
      // Home with the bet's app selected (or the bet itself when Polymarket is the only app).
      bet: () => {
        const at = homeEntries(cards).findIndex(
          (e) => (e.k === 'entry' && e.entry.id === bet?.id) || (e.k === 'app' && e.card.app === bet?.app),
        )
        return cards.length ? homeView(cards, Math.max(0, at), ctx) : null
      },
      away: () => (cards.length ? homeView(cards, 0, ctx) : null),
    }
    return DAY.map((step) => byKind[step.glance]())
  }, [cards, rehearsal])
}

/**
 * The frame a "trim at a loss" shortcut would raise for this holding, in the
 * glasses' own words: what happened, what it suggests in dollars, Skip first.
 * Its numbers are the holding's real ones, from its card.
 */
function proposalFrame(card: Card, close: CardAction): Card {
  const coin = card.target ?? card.title
  const name = card.subject ?? coin
  const said = [card.row?.text ?? '', ...card.body.map((l) => l.text)].join(' · ')
  // The shortcut that fits this holding's real risk: liquidation close ("Protect"), else its return.
  const liq = /liq ([\d.,]+%) away/i.exec(said)?.[1]
  const onMargin = /([+-]?[\d.,]+%) on margin/.exec(said)?.[1]
  const dollars = close.summary?.split(' · ').find((part) => part.startsWith('~$'))
  return {
    id: 'day-proposal',
    kind: 'alert',
    title: liq ? `Protect ${coin}` : `Trim ${coin}`,
    mode: card.mode,
    asOf: card.asOf,
    body: [
      {
        text: liq
          ? `${name} is ${liq} from liquidation`
          : onMargin
            ? `${name} hit ${onMargin} on margin`
            : name,
        tone: 'bright',
      },
      { text: dollars ? `Suggests: close 25% · ${dollars}` : 'Suggests: close 25%', tone: 'normal' },
    ],
    actions: [close],
    skip: 'day',
    // The frame's countdown, from the deck's own time so server and browser agree.
    expiresAt: (card.asOf ?? 0) + 24_000,
    icon: 'down',
    target: coin,
  }
}
