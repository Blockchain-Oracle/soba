'use client'

import {
  type Card,
  type CardAction,
  type CardEntry,
  type GlassView,
  type LensRow,
  VENUE_IDS,
  VENUES,
  type VenueId,
} from '@soba/core'
import { confirmView, glanceQty, voiceView } from '@soba/glass-format'
import {
  awayLayout,
  detailLayout,
  frameLayout,
  homeLayout,
  listLayout,
  reviewLayout,
  venueOf,
  voiceLayout,
} from '@soba/glass-format/frame'
import { alertView, appsOf, detailView, homeEntries, homeView, listView } from '@soba/glass-format/screens'
import { useMemo } from 'react'
import { useDemoFeed } from '../demo-feed'
import { deckContext, riskiestWithClose, useRehearsalDeck } from '../live-screens'
import type { ChapterLens } from './chapters'

/** What the landing's lenses can show: each chapter's screen, its moving beats, and the hero's app strip. */
export type FilmLens = Record<ChapterLens, GlassView | null> & {
  /** A chapter's screen on beat `n` (one beat ≈ half a second): selections step, words stream, prices move. */
  beat: (lens: ChapterLens, n: number) => GlassView | null
  /** The hero's strip: every app, the first `landed` flown in so far, the caret on `selected`. */
  apps: (selected: number, landed?: number) => GlassView | null
  /** The strip's order: connected apps first (they have numbers), then the rest. */
  order: VenueId[]
}

/** What the wearer says in the Ask chapter, a word a beat. */
const ASKED = 'close half my riskiest position'.split(' ')

/**
 * The lens in each chapter of the film (plan R7), built by the very screens the
 * glasses run, with their Lens 3.0 templates, from the live public demo
 * accounts (Hyperliquid, Polymarket). Every number is real; nothing is ever
 * sent from the landing. Where the demo has no such thing (a wallet), the
 * screen is priced from live quotes and says it isn't sent.
 */
export function useFilmLens(): FilmLens {
  const { cards, ticker } = useDemoFeed()
  const rehearsal = useRehearsalDeck()
  return useMemo(() => {
    const ctx = deckContext(cards)
    const positions = cards.filter((c) => c.kind === 'position')
    const cardOf = (id: string) => cards.find((c) => c.id === id)
    const found = riskiestWithClose(cards, rehearsal)
    const risky = positions[0]
    const withLayout = (view: GlassView | null, layout: GlassView['layout']) =>
      view && layout ? { ...view, layout } : view

    // Home, the selection on any of its first rows.
    const homeRows = Math.min(4, homeEntries(cards).length)
    const homeAt = (sel: number) =>
      cards.length ? withLayout(homeView(cards, sel, ctx), homeLayout(cards, sel)) : null
    const home = homeAt(0)

    // Needs you: the holdings, riskiest first, as the glasses list them.
    const entries: CardEntry[] = cards
      .filter((c) => c.row && (c.kind === 'position' || c.kind === 'prediction'))
      .slice(0, 8)
      .map((c) => ({
        id: c.id,
        text: c.row?.text ?? c.title,
        needs: c.row?.needs,
        go: { to: 'card', id: c.id },
      }))
    const needsAt = (sel: number): GlassView | null => {
      if (!entries.length) return null
      const view = listView(
        {
          header: ['Needs you · Real', 'Needs you'],
          rows: entries.map((e) => ({ text: e.text, needs: e.needs, tap: 'Tap: open' })),
          selected: sel,
          back: 'back',
        },
        ctx,
      )
      return withLayout(view, listLayout(entries, sel, cardOf)?.layout)
    }
    const needs = needsAt(0)

    // The alert: the riskiest holding's real distance from liquidation, as a notice (Done first).
    // The gauge when the API sends it; until then, the row's own words ("20% from liquidation").
    const liqWords = /([\d.]+)% from liq/.exec(risky?.row?.text ?? '')?.[1]
    const liq =
      risky?.row?.gauge?.kind === 'liq'
        ? risky.row.gauge.pct
        : liqWords !== undefined
          ? Number(liqWords)
          : null
    const riskCard: Card | null =
      risky && liq !== null
        ? {
            id: 'film-risk',
            kind: 'alert',
            title: 'Liquidation',
            mode: risky.mode,
            asOf: risky.asOf,
            icon: 'warning',
            opens: risky.id,
            body: [
              {
                text: `${risky.subject ?? risky.title} · ${liq.toFixed(liq < 10 ? 1 : 0)}% from liq`,
                tone: 'bright',
              },
              { text: 'Close part or add margin now', tone: 'normal' },
            ],
            actions: [],
          }
        : null
    const alert = riskCard ? withLayout(alertView(riskCard, 0, ctx), frameLayout(riskCard, 0, ctx.now)) : null

    // The read-back of "Close 25%" on that holding: its exact terms, the position before and after.
    const close = found ? withReview(found.close, found.card) : null
    const review =
      found && close ? withLayout(confirmView(found.card, close, ctx), reviewLayout(close, null)) : null

    const chartCard = positions[1] ?? risky
    const chart = chartCard
      ? withLayout(
          detailView(chartCard, { index: 0, count: Math.max(1, positions.length) }, ctx),
          detailLayout(chartCard),
        )
      : null

    const askAt = (n: number): GlassView => {
      // The words arrive one a beat, then stay a moment before the next question.
      const said = ASKED.slice(0, Math.min(ASKED.length, n % (ASKED.length + 6))).join(' ')
      return withLayout(
        voiceView({ phase: 'listening', text: said, how: 'hold' }, ctx),
        voiceLayout('listening', said),
      ) as GlassView
    }

    // The watchlist with its pulse line, from the live ticker.
    const quotes = ticker?.quotes ?? []
    const pct = (p: number | null) =>
      p === null ? '' : `${p >= 0 ? '+' : '-'}${Math.abs(p * 100).toFixed(1)}%`
    const price = (p: number) =>
      p.toLocaleString('en-US', { maximumFractionDigits: p < 10 ? 3 : p < 1000 ? 2 : 0 })
    const rows: LensRow[] = quotes.slice(0, 4).map((q) => ({
      text: q.symbol,
      value: price(q.price),
      tag: pct(q.changePct),
      tone: 'normal',
    }))
    const market = ticker?.market
    const pulse = [
      ...quotes.map((q) => `${q.symbol} ${price(q.price)} ${pct(q.changePct)}`),
      ...(market ? [`${market.outcome} ${Math.round(market.price * 100)}c`] : []),
    ]
    const watchAt = (n: number): GlassView | null => {
      if (!rows.length) return null
      // The pulse line steps through every quote, two at a time, every two seconds.
      const at = pulse.length ? Math.floor(n / 4) % pulse.length : 0
      const line = [...pulse.slice(at), ...pulse.slice(0, at)].slice(0, 2).join('   ')
      const sel = Math.floor(n / 6) % rows.length
      return {
        headerLeft: 'Watchlist',
        headerRight: '',
        body: rows.map((r, i) => ({
          text: `${i === sel ? '▶ ' : ''}${r.text} · ${r.value} · ${r.tag}`,
          tone: i === sel ? 'bright' : 'normal',
        })),
        hint: `Tap: open ${rows[sel]?.text ?? ''} · Double-tap: back`,
        freshness: 'live',
        layout: { kind: 'pulse', ticker: line.slice(0, 64), rows, selected: sel },
      }
    }

    // A wallet swap read back, priced from the live ETH quote; the lens says nothing is sent.
    const eth = quotes.find((q) => q.symbol === 'ETH')?.price
    const swap: GlassView | null = eth
      ? {
          headerLeft: 'Trust Wallet · Base',
          headerRight: 'not sent',
          body: [
            { text: `Swap 0.1 ETH → ${(0.1 * eth).toFixed(2)} USDC`, tone: 'bright' },
            { text: `rate ${Math.round(eth).toLocaleString('en-US')} · on Base`, tone: 'normal' },
            { text: 'Your wallet asks you to approve', tone: 'dim' },
          ],
          hint: 'Tap: send to wallet · Double-tap: back',
          freshness: 'live',
          layout: {
            kind: 'swap',
            venue: 'trust',
            big: ['Swap 0.1 ETH', `-> ${(0.1 * eth).toFixed(2)} USDC`],
            lines: [
              `rate ${Math.round(eth).toLocaleString('en-US')} · on Base`,
              'Your wallet asks you to approve',
            ],
          },
        }
      : null

    // Night: the clock, and what's still open (the holdings, as rows).
    const open = cards.filter((c) => c.row && (c.kind === 'position' || c.kind === 'prediction')).slice(0, 4)
    const night = 22 * 3_600_000 + 10 * 60_000
    const away: GlassView | null = open.length
      ? {
          headerLeft: 'While away · Real',
          headerRight: '',
          body: open.map((c) => ({ text: c.row?.text ?? c.title, tone: 'normal' as const })),
          hint: 'Tap: open Activity · Double-tap: home',
          freshness: 'live' as const,
          layout: {
            ...awayLayout([], new Date(new Date().setHours(0, 0, 0, 0) + night).getTime()),
            title: 'Still open',
            notes: [`${positions.length} positions`, 'nothing needs you'],
            items: open.map((c) => ({ time: '', text: (c.row?.text ?? c.title).slice(0, 40) })),
          },
        }
      : null

    // The hero's strip: the apps connected on the demo with their numbers, then every other app Sōba works with.
    const connected = appsOf(cards)
    const appCard = (id: VenueId) => connected.find((c) => venueOf(c) === id)
    const order = [...VENUE_IDS.filter((id) => appCard(id)), ...VENUE_IDS.filter((id) => !appCard(id))]
    const apps = (selected: number, landed = order.length): GlassView | null => {
      if (!cards.length) return null
      const sel = ((selected % order.length) + order.length) % order.length
      const id = order[sel] as VenueId
      const card = appCard(id)
      // Its name and money, then what's in it ("3 positions"), never the name and money again.
      const more = (card?.row?.text ?? '')
        .split(' · ')
        .filter((part) => part !== card?.title && !part.startsWith('$'))
        .join(' · ')
      const lines = card
        ? [[card.title, card.stat].filter(Boolean).join(' · '), more]
        : [`${VENUES[id].name} · ${VENUES[id].blurb}`, 'Connect it on the website']
      const shown = order.slice(0, Math.max(0, Math.min(order.length, landed)))
      return {
        headerLeft: 'Your apps',
        headerRight: `${sel + 1}/${order.length}`,
        body: lines.map((text, i) => ({ text, tone: i === 0 ? 'bright' : 'normal' })),
        hint: card ? `Tap: open ${VENUES[id].name} · Double-tap: back` : 'Double-tap: back',
        freshness: 'live',
        layout: {
          kind: 'strip',
          apps: shown.map((v) => {
            const c = appCard(v)
            return { venue: v, state: c ? (c.row?.needs ? 'act' : 'ok') : 'add' }
          }),
          selected: sel < shown.length ? sel : -1,
          lines: lines.filter(Boolean).map((l) => l.slice(0, 60)),
        },
      }
    }

    const views: Record<ChapterLens, GlassView | null> = {
      home,
      needs,
      alert,
      review,
      chart,
      ask: askAt(ASKED.length),
      watch: watchAt(0),
      swap,
      away,
    }
    const beat = (lens: ChapterLens, n: number): GlassView | null => {
      switch (lens) {
        case 'home':
          return homeRows ? homeAt(Math.floor(n / 4) % homeRows) : home
        case 'needs':
          return needsAt(Math.floor(n / 3) % Math.max(1, Math.min(4, entries.length)))
        case 'ask':
          return askAt(n)
        case 'watch':
          return watchAt(n)
        default:
          return views[lens]
      }
    }
    return { ...views, beat, apps, order }
  }, [cards, rehearsal, ticker])
}

/**
 * The read-back's before → after: the API's own, or, from an API that predates
 * it, the same numbers read from the action's sealed terms (what would be sent).
 */
function withReview(action: CardAction, card: Card): CardAction {
  if (action.review || !action.terms) return action
  const held = sealedNumbers(action.terms)
  if (!held) return action
  const symbol = (card.subject ?? card.title).split(' ')[0] ?? ''
  const left = held.held - held.size
  return {
    ...action,
    review: {
      rows: [
        {
          label: 'Size',
          before: glanceQty(held.held).slice(0, 12),
          after: left > 0 ? `${glanceQty(left)} ${symbol}`.slice(0, 16) : 'closed',
        },
      ],
    },
  }
}

/** `{"a":…,"t":…,"b":"{\"held\":6984.4,\"size\":1746.1}"}~mac` → the held size and the size sent. */
function sealedNumbers(sealed: string): { held: number; size: number } | null {
  try {
    const payload = JSON.parse(sealed.slice(0, sealed.lastIndexOf('}') + 1)) as { b?: string }
    const body = JSON.parse(payload.b ?? '') as { held?: unknown; size?: unknown }
    return typeof body.held === 'number' && typeof body.size === 'number' && body.held > 0 && body.size > 0
      ? { held: body.held, size: body.size }
      : null
  } catch {
    return null
  }
}
