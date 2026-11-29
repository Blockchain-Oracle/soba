import type { Mode } from '@soba/core'
import type { Position as CcxtPosition, Market } from 'ccxt'
import { liquidationDistancePct, type Position } from '../types'
import type { CexVenue } from './exchange'

/**
 * What we keep per open position: the Sōba-facing fields plus the native
 * details actions need (contract count, hedge side). Exchanges push account
 * changes on their own schedule, so price-driven numbers (PnL, return,
 * liquidation distance) are recomputed from the live mark price instead.
 */
export interface NativePosition {
  /** CCXT unified symbol, e.g. "BTC/USDT:USDT". */
  ccxtSymbol: string
  base: string
  side: 'long' | 'short'
  /** Absolute number of contracts (OKX contracts can be 0.01 BTC each). */
  contracts: number
  contractSize: number
  entryPrice: number
  /** Last mark price from the account data; the live feed overrides it. */
  markPrice: number
  leverage: number
  marginMode: 'cross' | 'isolated'
  liquidationPrice: number | null
  /** Position-level stop (Bybit "trading stop"), if the exchange reports one. */
  positionStop: number | null
  positionStopFull?: boolean
  /** Bybit's take-profit kept on the position itself. */
  positionTarget: number | null
  hedged: boolean
}

export interface StopInfo {
  ccxtSymbol: string
  /** A stop (on the losing side of the price) or a target (take-profit, on the winning side). */
  kind: 'stop' | 'target'
  /** Which position side it closes. */
  protects: 'long' | 'short'
  triggerPrice: number
  /** null = a position-level stop (Bybit), not a separate order. */
  orderId: string | null
}

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** A leverage worked out from notional ÷ margin: a whole number when it's within 0.05 of one, else two decimals. */
export function snapLeverage(raw: number): number {
  const whole = Math.round(raw)
  return Math.abs(raw - whole) < 0.05 ? whole : Math.round(raw * 100) / 100
}

export function positionKey(ccxtSymbol: string, side: 'long' | 'short'): string {
  return `${ccxtSymbol}#${side}`
}

/** CCXT position → our native record, or null for a flat/unknown position. */
export function fromCcxt(p: CcxtPosition, market: Market | undefined): NativePosition | null {
  const contracts = Math.abs(num(p.contracts) ?? 0)
  if (!contracts || !p.symbol) return null
  const side = p.side === 'long' || p.side === 'short' ? p.side : null
  if (!side) return null
  const contractSize = num(p.contractSize) ?? num(market?.contractSize) ?? 1
  const entryPrice = num(p.entryPrice)
  if (!entryPrice) return null
  const markPrice = num(p.markPrice) ?? entryPrice
  const size = contracts * contractSize
  // Some endpoints (Binance positionRisk v3) omit leverage; notional ÷ initial margin recovers it,
  // to within float noise (4.9999999987x), so it's snapped to the step the exchange sets it in.
  const initialMargin = num(p.initialMargin)
  const leverage =
    num(p.leverage) ??
    (initialMargin && initialMargin > 0 ? snapLeverage((size * markPrice) / initialMargin) : 1)
  const liq = num(p.liquidationPrice)
  return {
    ccxtSymbol: p.symbol,
    base: market?.base ?? p.symbol.split('/')[0] ?? p.symbol,
    side,
    contracts,
    contractSize,
    entryPrice,
    markPrice,
    leverage: Math.max(1, leverage),
    marginMode: p.marginMode === 'isolated' ? 'isolated' : 'cross',
    liquidationPrice: liq && liq > 0 ? liq : null,
    positionStop: num(p.stopLossPrice) || null,
    positionStopFull: p.info?.tpslMode === 'Full',
    positionTarget: num(p.takeProfitPrice) || null,
    hedged: p.hedged === true,
  }
}

/** Native record + the latest mark price → the card-ready Position. */
export function toPosition(
  n: NativePosition,
  ctx: {
    connectionId: string
    venue: CexVenue
    mode: Mode
    mark: number | undefined
    stops: StopInfo[]
    asOf: number
  },
): Position {
  const mark = ctx.mark && ctx.mark > 0 ? ctx.mark : n.markPrice
  const size = n.contracts * n.contractSize
  const direction = n.side === 'long' ? 1 : -1
  // Linear contracts: PnL in the quote currency (USDT ≈ USD).
  const unrealizedPnlUsd = (mark - n.entryPrice) * size * direction
  const margin = (size * n.entryPrice) / n.leverage
  const mine = (kind: StopInfo['kind']) =>
    ctx.stops.find((s) => s.kind === kind && s.ccxtSymbol === n.ccxtSymbol && s.protects === n.side)
  const orderStop = mine('stop')
  return {
    connectionId: ctx.connectionId,
    venue: ctx.venue,
    mode: ctx.mode,
    symbol: n.base,
    instrument: n.ccxtSymbol,
    side: n.side,
    size,
    entryPrice: n.entryPrice,
    markPrice: mark,
    unrealizedPnlUsd,
    returnOnMargin: margin > 0 ? unrealizedPnlUsd / margin : 0,
    leverage: n.leverage,
    marginMode: n.marginMode,
    liquidationPrice: n.liquidationPrice,
    liquidationDistancePct: liquidationDistancePct(n.side, mark, n.liquidationPrice),
    stopPrice: n.positionStop ?? orderStop?.triggerPrice ?? null,
    ...(ctx.venue === 'bybit' && n.positionStopFull && n.positionStop
      ? { fullPositionStop: n.positionStop }
      : {}),
    takeProfitPrice: n.positionTarget ?? mine('target')?.triggerPrice ?? null,
    asOf: ctx.asOf,
  }
}
