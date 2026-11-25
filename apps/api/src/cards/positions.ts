import {
  APP,
  type Card,
  type CardAction,
  DEFAULT_GLASSES_SETTINGS,
  FRESHNESS,
  GLYPH,
  type Mode,
  modeLabelFor,
  type Presets,
  RISK,
  VENUES,
} from '@soba/core'
import { bar } from '@soba/glass-format'
import type { AccountSnapshot, Position, VenueAction } from '../venues/types'
import { formatQty, formatUsd, formatUsdPrice, signedPct, signedUsd } from './numbers'

/**
 * Turns live account data into glasses cards. Numbers first, labels second;
 * the one thing that matters (closest liquidation) is always on the session card.
 */

export function positionCardId(p: Position): string {
  return `pos:${p.connectionId}:${p.instrument}:${p.side}`
}

/** Action ids are opaque to the plugin; the server re-validates them against live state. */
export function encodeAction(connectionId: string, action: VenueAction): string {
  const head = `${connectionId}|${action.kind}|${action.instrument}|${action.side}`
  switch (action.kind) {
    case 'close':
      return `${head}|${action.percent}`
    case 'margin':
      return `${head}|${action.deltaUsd}`
    case 'stop':
      return `${head}|${action.distancePct}`
    case 'clearStop':
      return `${head}|0`
  }
}

/** Only the user's preset values decode; anything else (a tampered or stale id) is refused. */
export function decodeAction(
  id: string,
  presets: Presets = DEFAULT_GLASSES_SETTINGS.presets,
): { connectionId: string; action: VenueAction } | null {
  const parts = id.split('|')
  if (parts.length !== 5) return null
  const [connectionId, kind, instrument, side, raw] = parts as [string, string, string, string, string]
  const value = Number(raw)
  if (!connectionId || !instrument || !Number.isFinite(value)) return null
  if (side !== 'long' && side !== 'short') return null
  const target = { instrument, side } as const
  switch (kind) {
    case 'close':
      return presets.closePercents.includes(value)
        ? { connectionId, action: { ...target, kind: 'close', percent: value } }
        : null
    case 'margin':
      return Math.abs(value) === presets.marginStepUsd
        ? { connectionId, action: { ...target, kind: 'margin', deltaUsd: value } }
        : null
    case 'stop':
      return value === presets.stopDistancePct
        ? { connectionId, action: { ...target, kind: 'stop', distancePct: value } }
        : null
    case 'clearStop':
      return { connectionId, action: { ...target, kind: 'clearStop' } }
    default:
      return null
  }
}

function sideLabel(p: Position): string {
  return `${p.symbol} ${p.side} ${Math.round(p.leverage)}x`
}

function where(p: Position): string {
  return `${VENUES[p.venue].name} ${GLYPH.dot} ${modeLabelFor(p.venue, p.mode)}`
}

function liqLine(p: Position): Card['body'][number] {
  if (p.liquidationDistancePct === null) return { text: 'no liquidation price', tone: 'dim' }
  const pct = p.liquidationDistancePct
  if (pct >= 100) return { text: `liq far away ${bar(1, 8)}`, tone: 'dim' }
  const urgent = pct < RISK.urgentLiqDistancePct
  // Bar fills as distance grows: a short bar means danger.
  const ratio = Math.min(1, pct / (RISK.warnLiqDistancePct * 2))
  return { text: `liq ${pct.toFixed(0)}% away ${bar(ratio, 8)}`, tone: urgent ? 'bright' : 'normal' }
}

function targetOf(p: Position): { instrument: string; side: Position['side'] } {
  return { instrument: p.instrument, side: p.side }
}

/**
 * What an action on a position is called, and its read-back: the same words
 * whether it came from a preset on the card or from a spoken command.
 */
export function venueWords(p: Position, action: VenueAction): Pick<CardAction, 'label' | 'confirm'> {
  switch (action.kind) {
    case 'close': {
      const { percent } = action
      const qty = percent === 100 ? p.size : p.size * (percent / 100)
      return {
        label: percent === 100 ? 'Close all' : `Close ${percent}%`,
        confirm: [
          {
            text: `${percent === 100 ? 'Close all of' : `Close ${percent}% of`} ${sideLabel(p)}`,
            tone: 'bright',
          },
          {
            text: `${formatQty(qty)} ${p.symbol} at market, ~${formatUsdPrice(p.markPrice)}`,
            tone: 'normal',
          },
          { text: where(p), tone: 'dim' },
        ],
      }
    }
    case 'margin': {
      const delta = action.deltaUsd
      return {
        label: delta > 0 ? `Add $${delta} margin` : `Remove $${-delta} margin`,
        confirm: [
          { text: `${delta > 0 ? 'Add' : 'Remove'} $${Math.abs(delta)} margin`, tone: 'bright' },
          { text: `${sideLabel(p)} ${GLYPH.dot} isolated`, tone: 'normal' },
          { text: where(p), tone: 'dim' },
        ],
      }
    }
    case 'stop': {
      const away = action.distancePct / 100
      const trigger = p.side === 'long' ? p.markPrice * (1 - away) : p.markPrice * (1 + away)
      return {
        label: `Set stop ${action.distancePct}% away`,
        confirm: [
          { text: `Stop ${sideLabel(p)} at ${formatUsdPrice(trigger)}`, tone: 'bright' },
          { text: `${action.distancePct}% from mark, closes the whole position`, tone: 'normal' },
          { text: where(p), tone: 'dim' },
        ],
      }
    }
    case 'clearStop':
      return {
        label: 'Clear stop',
        confirm: [
          {
            text:
              p.stopPrice === null ? 'Clear the stop' : `Clear the stop at ${formatUsdPrice(p.stopPrice)}`,
            tone: 'bright',
          },
          { text: `${sideLabel(p)} will have no stop`, tone: 'normal' },
          { text: where(p), tone: 'dim' },
        ],
      }
  }
}

export function positionActions(p: Position, presets: Presets): CardAction[] {
  const make = (action: VenueAction): CardAction => ({
    id: encodeAction(p.connectionId, action),
    ...venueWords(p, action),
  })
  const actions: CardAction[] = presets.closePercents.map((percent) =>
    make({ ...targetOf(p), kind: 'close', percent }),
  )
  if (p.marginMode === 'isolated') {
    for (const delta of [presets.marginStepUsd, -presets.marginStepUsd]) {
      actions.push(make({ ...targetOf(p), kind: 'margin', deltaUsd: delta }))
    }
  }
  actions.push(
    p.stopPrice === null
      ? make({ ...targetOf(p), kind: 'stop', distancePct: presets.stopDistancePct })
      : make({ ...targetOf(p), kind: 'clearStop' }),
  )
  return actions
}

export function positionCard(p: Position, presets: Presets = DEFAULT_GLASSES_SETTINGS.presets): Card {
  const lines: Card['body'] = [
    { text: `${sideLabel(p)}  ${signedPct(p.returnOnMargin * 100)}`, tone: 'bright' },
    {
      text: `${signedUsd(p.unrealizedPnlUsd)} ${GLYPH.dot} ${formatQty(p.size)} ${p.symbol}`,
      tone: 'normal',
    },
    liqLine(p),
    {
      text: `entry ${formatUsdPrice(p.entryPrice)} ${GLYPH.dot} mark ${formatUsdPrice(p.markPrice)}${
        p.stopPrice !== null ? ` ${GLYPH.dot} stop ${formatUsdPrice(p.stopPrice)}` : ''
      }`,
      tone: 'dim',
    },
  ]
  return {
    id: positionCardId(p),
    kind: 'position',
    title: VENUES[p.venue].name,
    mode: p.mode,
    asOf: p.asOf,
    body: lines,
    actions: positionActions(p, presets),
  }
}

/** Positions most at risk first (closest liquidation), then by size of the move. */
export function byUrgency(a: Position, b: Position): number {
  const da = a.liquidationDistancePct ?? Number.POSITIVE_INFINITY
  const db = b.liquidationDistancePct ?? Number.POSITIVE_INFINITY
  if (da !== db) return da - db
  return Math.abs(b.unrealizedPnlUsd) - Math.abs(a.unrealizedPnlUsd)
}

export function liveSessionCard(input: {
  firstName: string
  snapshots: AccountSnapshot[]
  connectedApps: number
  /** The mode the user is viewing (badge on the card). */
  mode?: Mode
}): Card {
  const positions = input.snapshots.flatMap((s) => s.positions).sort(byUrgency)
  const predictions = input.snapshots.flatMap((s) => s.predictions ?? [])
  const total =
    positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0) +
    predictions.reduce((sum, p) => sum + p.pnlUsd, 0)
  const open = positions.length + predictions.length
  const modes = new Set(input.snapshots.map((s) => s.mode))
  // The session is as fresh as its streamed data; polled wallets only count when they are all there is.
  const streamed = input.snapshots.filter((s) => VENUES[s.venue].kind !== 'wallet')
  const timed = streamed.length ? streamed : input.snapshots
  const asOf = timed.length ? Math.min(...timed.map((s) => s.asOf)) : undefined
  const top = positions[0]

  const body: Card['body'] = []
  if (open === 0) {
    body.push({ text: 'No open positions', tone: 'bright' })
  } else {
    body.push({
      text: `${signedUsd(total)} open ${GLYPH.dot} ${open} position${open === 1 ? '' : 's'}`,
      tone: 'bright',
    })
  }
  if (top && top.liquidationDistancePct !== null && top.liquidationDistancePct < RISK.warnLiqDistancePct) {
    body.push({
      text: `${top.symbol} liq ${top.liquidationDistancePct.toFixed(0)}% away`,
      tone: top.liquidationDistancePct < RISK.urgentLiqDistancePct ? 'bright' : 'normal',
    })
  } else {
    const won = predictions.filter((p) => p.redeemable)
    body.push(
      won.length
        ? { text: `${won.length} market${won.length === 1 ? '' : 's'} won, ready to redeem`, tone: 'normal' }
        : { text: 'Nothing urgent', tone: 'normal' },
    )
  }
  const apps = `${input.connectedApps} app${input.connectedApps === 1 ? '' : 's'}`
  const values = input.snapshots.map((s) => s.accountValueUsd).filter((v): v is number => v !== null)
  body.push({
    text: values.length
      ? `${formatUsd(values.reduce((sum, v) => sum + v, 0))} across ${apps}`
      : `${apps} connected`,
    tone: 'dim',
  })

  return {
    id: 'session',
    kind: 'session',
    title: APP.name,
    mode: input.mode ?? (modes.size === 1 ? [...modes][0] : undefined),
    asOf,
    staleAfterMs: streamed.length ? undefined : FRESHNESS.polledStaleAfterMs,
    body,
    actions: [],
  }
}
