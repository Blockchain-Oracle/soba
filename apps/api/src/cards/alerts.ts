import {
  type Card,
  type CardAction,
  GLYPH,
  type LensIcon,
  type Mode,
  type NoticeAbout,
  type WatchItem,
} from '@soba/core'
import { formatCents, signedCents } from '@soba/glass-format'
import type { Trigger } from '../alerts/rules'
import { formatQty, formatUsdPrice, signedPct } from './numbers'

/** "Mark 95,210 · liq 91,200 · 0.05 BTC": what to look at on a position near liquidation, within 40. */
function dangerFoot(p: {
  markPrice: number
  liquidationPrice: number | null
  size: number
  symbol: string
}): string {
  const mark = `Mark ${formatUsdPrice(p.markPrice)}`
  const liq = p.liquidationPrice === null ? null : `liq ${formatUsdPrice(p.liquidationPrice)}`
  const size = `${formatQty(Math.abs(p.size))} ${p.symbol}`
  return (
    [[mark, liq, size], [mark, liq], [mark]]
      .map((parts) => parts.filter(Boolean).join(` ${GLYPH.dot} `))
      .find((line) => line.length <= 40) ?? mark
  )
}

/**
 * Notices as lens frames (final spec, "Alert frames"): two lines of what and
 * why, then Done first and one way to look closer (View position, or View
 * activity). A notice never carries trade buttons: any money action goes
 * through its holding's own review.
 */

export const MUTE_ACTION = 'alerts.mute'
export const UNMUTE_ACTION = 'alerts.unmute'

/** Home's first row while paused: "Alerts paused · resume". */
export function unmuteAction(): CardAction {
  return {
    id: UNMUTE_ACTION,
    label: 'Alerts paused · resume',
    verb: 'resume',
    confirm: [
      { text: 'Resume alerts and requests?', tone: 'bright' },
      { text: 'Show new notices and trade requests', tone: 'normal' },
    ],
  }
}

/** "14:47", for "paused till 14:47", in the wearer's time zone (the server's if unknown or invalid). */
export function clockTime(at: number, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
  try {
    return new Date(at).toLocaleTimeString('en-GB', { ...options, timeZone })
  } catch {
    return new Date(at).toLocaleTimeString('en-GB', options)
  }
}

/** What a notice says: on the lens, on the website (a toast) and in Activity (`summary`). */
export interface AlertText {
  /** The frame's header: "Risk", "Price alert", "Fill", or a shortcut's name. */
  title: string
  lines: string[]
  summary: string
  mode?: Mode
  /** Notices with the same key replace each other on the website (a burst of fills shows as one). */
  replaces?: string
  /** The lens's icon beside the first two lines. */
  icon?: LensIcon
  /** The holding it's about, still open: the frame offers View position. */
  opens?: string
  /** For the website's toast: the coin, the app and the tone. */
  about?: NoticeAbout
}

/** A line someone typed, as typed (59,928.4), not rounded like a live price. */
const exact = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 8 })

const sideOf = (p: { symbol: string; side: string; leverage: number }) =>
  `${p.symbol} ${p.side} ${Math.round(p.leverage)}x`

export function describeTrigger(
  trigger: Trigger,
  items: Map<string, WatchItem>,
  /** The configured thresholds, so a risk notice says which rule it crossed. */
  rules: { liqWithinPct?: number; movePct?: number } = {},
): AlertText {
  switch (trigger.kind) {
    case 'liquidation': {
      const p = trigger.position
      const distance = trigger.distancePct
      return {
        title: 'Liquidation',
        mode: p.mode,
        lines: [
          `${p.symbol} ${p.side} ${GLYPH.dot} liq ${distance.toFixed(1)}% away`,
          // The danger card's foot (Lens 3.0 d6): mark, liquidation and size, the most that fits.
          dangerFoot(p),
        ],
        summary: `${sideOf(p)} is ${distance.toFixed(1)}% from liquidation`,
        icon: 'warning',
      }
    }
    case 'move': {
      const p = trigger.position
      const now = p.returnOnMargin * 100
      return {
        title: 'Risk',
        mode: p.mode,
        lines: [
          `${p.symbol} ${p.side} ${GLYPH.dot} ${signedPct(now)} on margin`,
          rules.movePct !== undefined
            ? `Rule: moves ${rules.movePct}% on margin`
            : `Moved ${signedPct(trigger.change, 0)} on margin`,
        ],
        summary: `${sideOf(p)} moved ${signedPct(trigger.change, 0)} on margin (now ${signedPct(now)})`,
        icon: trigger.change >= 0 ? 'up' : 'down',
      }
    }
    case 'odds': {
      const bet = trigger.prediction
      return {
        title: 'Price alert',
        mode: bet.mode,
        lines: [
          `${bet.outcome} ${formatCents(bet.price)} ${GLYPH.dot} moved ${signedCents(trigger.change)}`,
          bet.title,
        ],
        summary: `${bet.outcome} on “${bet.title}” moved ${signedCents(trigger.change)} to ${formatCents(bet.price)}`,
        icon: trigger.change >= 0 ? 'up' : 'down',
      }
    }
    case 'price': {
      const item = items.get(trigger.itemId)
      const verb = trigger.alert.direction === 'above' ? 'rose above' : 'fell below'
      if (!item || item.kind === 'coin') {
        const symbol = item?.kind === 'coin' ? item.symbol : 'Price'
        return {
          title: 'Price alert',
          lines: [
            `${symbol} ${verb} ${exact(trigger.alert.value)}`,
            `Now ${formatUsdPrice(trigger.price)} ${GLYPH.dot} one-time alert`,
          ],
          summary: `${symbol} ${verb} $${exact(trigger.alert.value)} (now $${formatUsdPrice(trigger.price)})`,
          icon: 'bell',
        }
      }
      return {
        title: 'Price alert',
        lines: [
          `${item.outcome} ${verb} ${formatCents(trigger.alert.value)} ${GLYPH.dot} now ${formatCents(trigger.price)}`,
          item.title,
        ],
        summary: `${item.outcome} on “${item.title}” ${verb} ${formatCents(trigger.alert.value)} (now ${formatCents(trigger.price)})`,
        icon: 'bell',
      }
    }
  }
}

/**
 * A notice frame. Its id says what kind it is to the lens: `fill:` ids batch
 * together and wait for an idle moment; others show on the next passive screen.
 */
export function alertCard(
  text: AlertText,
  opts: { id?: string; subject?: string; fill?: Card['fill'] } = {},
  now = Date.now(),
): Card {
  return {
    id: opts.id ?? `alert-${now}`,
    kind: 'alert',
    title: text.title,
    mode: text.mode,
    asOf: now,
    body: text.lines.slice(0, 2).map((line, i) => ({ text: line, tone: i === 0 ? 'bright' : 'normal' })),
    actions: [],
    ...(text.icon ? { icon: text.icon } : {}),
    ...(text.opens ? { opens: text.opens } : {}),
    ...(opts.subject ? { subject: opts.subject } : {}),
    ...(opts.fill ? { fill: opts.fill } : {}),
  }
}
