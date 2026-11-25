import { type Card, type CardAction, GLYPH, type Mode, VENUES, type WatchItem } from '@soba/core'
import { formatCents, signedCents } from '@soba/glass-format'
import type { Trigger } from '../alerts/rules'
import { formatQty, formatUsdPrice, signedPct, signedUsd } from './numbers'

/**
 * Alerts as glasses cards: the one line that matters first, then the numbers
 * behind it. An alert sits over whatever the lens shows; tap opens its actions
 * (the position's own, and mute), double-tap dismisses it.
 */

export const MUTE_ACTION = 'alerts.mute'
export const UNMUTE_ACTION = 'alerts.unmute'

export function muteAction(): CardAction {
  return {
    id: MUTE_ACTION,
    label: 'Mute alerts 15 min',
    confirm: [
      { text: 'Mute alerts for 15 minutes?', tone: 'bright' },
      { text: 'They still land in Activity', tone: 'dim' },
    ],
  }
}

export function unmuteAction(): CardAction {
  return {
    id: UNMUTE_ACTION,
    label: 'Unmute alerts',
    confirm: [
      { text: 'Turn alerts back on?', tone: 'bright' },
      { text: 'They show on the lens again', tone: 'dim' },
    ],
  }
}

/** "14:47", for "muted till 14:47", in the wearer's time zone (the server's if unknown or invalid). */
export function clockTime(at: number, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
  try {
    return new Date(at).toLocaleTimeString('en-GB', { ...options, timeZone })
  } catch {
    return new Date(at).toLocaleTimeString('en-GB', options)
  }
}

/** What an alert says: on the lens, on the website (a toast) and in Activity (`summary`). */
export interface AlertText {
  title: string
  lines: string[]
  summary: string
  mode?: Mode
}

/** A line someone typed, as typed (59,928.4), not rounded like a live price. */
const exact = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 8 })

const sideOf = (p: { symbol: string; side: string; leverage: number }) =>
  `${p.symbol} ${p.side} ${Math.round(p.leverage)}x`

export function describeTrigger(trigger: Trigger, items: Map<string, WatchItem>): AlertText {
  switch (trigger.kind) {
    case 'liquidation': {
      const p = trigger.position
      const distance = trigger.distancePct
      return {
        title: VENUES[p.venue].name,
        mode: p.mode,
        lines: [
          `${sideOf(p)} liq ${distance.toFixed(0)}% away`,
          `mark ${formatUsdPrice(p.markPrice)}${
            p.liquidationPrice !== null ? ` ${GLYPH.dot} liq ${formatUsdPrice(p.liquidationPrice)}` : ''
          }`,
          `${signedUsd(p.unrealizedPnlUsd)} open`,
        ],
        summary: `${sideOf(p)} is ${distance.toFixed(1)}% from liquidation`,
      }
    }
    case 'move': {
      const p = trigger.position
      const now = p.returnOnMargin * 100
      return {
        title: VENUES[p.venue].name,
        mode: p.mode,
        lines: [
          `${sideOf(p)} ${signedPct(trigger.change, 0)} on margin`,
          `${signedUsd(p.unrealizedPnlUsd)} open ${GLYPH.dot} now ${signedPct(now)}`,
          `mark ${formatUsdPrice(p.markPrice)}`,
        ],
        summary: `${sideOf(p)} moved ${signedPct(trigger.change, 0)} on margin (now ${signedPct(now)})`,
      }
    }
    case 'odds': {
      const bet = trigger.prediction
      return {
        title: VENUES[bet.venue].name,
        mode: bet.mode,
        lines: [
          `${bet.outcome} ${formatCents(bet.price)}  ${signedCents(trigger.change)}`,
          bet.title,
          `${signedUsd(bet.pnlUsd)} on ${formatQty(bet.shares)} shares`,
        ],
        summary: `${bet.outcome} on “${bet.title}” moved ${signedCents(trigger.change)} to ${formatCents(bet.price)}`,
      }
    }
    case 'price': {
      const item = items.get(trigger.itemId)
      const verb = trigger.alert.direction === 'above' ? 'rose above' : 'fell below'
      if (!item || item.kind === 'coin') {
        const symbol = item?.kind === 'coin' ? item.symbol : 'Price'
        return {
          title: 'Watchlist',
          lines: [
            `${symbol} ${verb} ${exact(trigger.alert.value)}`,
            `now ${formatUsdPrice(trigger.price)}`,
            'One-time alert: set it again on the website',
          ],
          summary: `${symbol} ${verb} $${exact(trigger.alert.value)} (now $${formatUsdPrice(trigger.price)})`,
        }
      }
      return {
        title: 'Polymarket',
        lines: [
          `${item.outcome} ${verb} ${formatCents(trigger.alert.value)}`,
          item.title,
          `now ${formatCents(trigger.price)}`,
        ],
        summary: `${item.outcome} on “${item.title}” ${verb} ${formatCents(trigger.alert.value)} (now ${formatCents(trigger.price)})`,
      }
    }
  }
}

export function alertCard(text: AlertText, actions: CardAction[], now = Date.now()): Card {
  const last = text.lines.length - 1
  return {
    id: `alert-${now}`,
    kind: 'alert',
    title: text.title,
    mode: text.mode,
    // No age on the header: an alert is a moment, not a feed that can go stale.
    body: text.lines.slice(0, 4).map((line, i) => ({
      text: line,
      tone: i === 0 ? 'bright' : i === last && last > 1 ? 'dim' : 'normal',
    })),
    hint: actions.length > 1 ? 'tap for actions · double-tap dismiss' : 'tap to mute · double-tap dismiss',
    actions,
  }
}
