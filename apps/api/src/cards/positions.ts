import { APP, type Card, type CardAction, GLYPH, modeLabelFor, PRESETS, RISK, VENUES } from '@soba/core'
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

/** Only preset values decode; anything else (a tampered or stale id) is refused. */
export function decodeAction(id: string): { connectionId: string; action: VenueAction } | null {
  const parts = id.split('|')
  if (parts.length !== 5) return null
  const [connectionId, kind, instrument, side, raw] = parts as [string, string, string, string, string]
  const value = Number(raw)
  if (!connectionId || !instrument || !Number.isFinite(value)) return null
  if (side !== 'long' && side !== 'short') return null
  const target = { instrument, side } as const
  switch (kind) {
    case 'close':
      return PRESETS.closePercents.includes(value as 25 | 50 | 100)
        ? { connectionId, action: { ...target, kind: 'close', percent: value } }
        : null
    case 'margin':
      return Math.abs(value) === PRESETS.marginStepUsd
        ? { connectionId, action: { ...target, kind: 'margin', deltaUsd: value } }
        : null
    case 'stop':
      return value === PRESETS.stopDistancePct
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

function positionActions(p: Position): CardAction[] {
  const actions: CardAction[] = PRESETS.closePercents.map((percent) => {
    const qty = percent === 100 ? p.size : p.size * (percent / 100)
    return {
      id: encodeAction(p.connectionId, { ...targetOf(p), kind: 'close', percent }),
      label: percent === 100 ? 'Close all' : `Close ${percent}%`,
      confirm: [
        {
          text: `${percent === 100 ? 'Close all of' : `Close ${percent}% of`} ${sideLabel(p)}`,
          tone: 'bright',
        },
        { text: `${formatQty(qty)} ${p.symbol} at market, ~${formatUsdPrice(p.markPrice)}`, tone: 'normal' },
        { text: where(p), tone: 'dim' },
      ],
    }
  })

  if (p.marginMode === 'isolated') {
    for (const delta of [PRESETS.marginStepUsd, -PRESETS.marginStepUsd]) {
      actions.push({
        id: encodeAction(p.connectionId, { ...targetOf(p), kind: 'margin', deltaUsd: delta }),
        label: delta > 0 ? `Add $${delta} margin` : `Remove $${-delta} margin`,
        confirm: [
          { text: `${delta > 0 ? 'Add' : 'Remove'} $${Math.abs(delta)} margin`, tone: 'bright' },
          { text: `${sideLabel(p)} ${GLYPH.dot} isolated`, tone: 'normal' },
          { text: where(p), tone: 'dim' },
        ],
      })
    }
  }

  if (p.stopPrice === null) {
    const away = PRESETS.stopDistancePct / 100
    const trigger = p.side === 'long' ? p.markPrice * (1 - away) : p.markPrice * (1 + away)
    actions.push({
      id: encodeAction(p.connectionId, {
        ...targetOf(p),
        kind: 'stop',
        distancePct: PRESETS.stopDistancePct,
      }),
      label: `Set stop ${PRESETS.stopDistancePct}% away`,
      confirm: [
        { text: `Stop ${sideLabel(p)} at ${formatUsdPrice(trigger)}`, tone: 'bright' },
        { text: `${PRESETS.stopDistancePct}% from mark, closes the whole position`, tone: 'normal' },
        { text: where(p), tone: 'dim' },
      ],
    })
  } else {
    actions.push({
      id: encodeAction(p.connectionId, { ...targetOf(p), kind: 'clearStop' }),
      label: 'Clear stop',
      confirm: [
        { text: `Clear the stop at ${formatUsdPrice(p.stopPrice)}`, tone: 'bright' },
        { text: `${sideLabel(p)} will have no stop`, tone: 'normal' },
        { text: where(p), tone: 'dim' },
      ],
    })
  }
  return actions
}

export function positionCard(p: Position): Card {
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
    actions: positionActions(p),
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
}): Card {
  const positions = input.snapshots.flatMap((s) => s.positions).sort(byUrgency)
  const total = positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0)
  const modes = new Set(input.snapshots.map((s) => s.mode))
  const asOf = input.snapshots.length ? Math.min(...input.snapshots.map((s) => s.asOf)) : undefined
  const top = positions[0]

  const body: Card['body'] = []
  if (positions.length === 0) {
    body.push({ text: 'No open positions', tone: 'bright' })
  } else {
    body.push({
      text: `${signedUsd(total)} open ${GLYPH.dot} ${positions.length} position${positions.length === 1 ? '' : 's'}`,
      tone: 'bright',
    })
  }
  if (top && top.liquidationDistancePct !== null && top.liquidationDistancePct < RISK.warnLiqDistancePct) {
    body.push({
      text: `${top.symbol} liq ${top.liquidationDistancePct.toFixed(0)}% away`,
      tone: top.liquidationDistancePct < RISK.urgentLiqDistancePct ? 'bright' : 'normal',
    })
  } else {
    body.push({ text: 'Nothing urgent', tone: 'normal' })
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
    mode: modes.size === 1 ? [...modes][0] : undefined,
    asOf,
    body,
    actions: [],
  }
}
