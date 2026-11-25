import type { Mode } from '@soba/core'
import { type AccountSnapshot, liquidationDistancePct, type Position } from '../types'

/** The fields we read from Hyperliquid's clearinghouseState (REST or WebSocket). */
export interface ClearinghouseLike {
  marginSummary: { accountValue: string }
  /** Perp USDC that could be withdrawn now. */
  withdrawable?: string
  assetPositions: {
    position: {
      coin: string
      szi: string
      entryPx: string
      positionValue: string
      unrealizedPnl: string
      returnOnEquity: string
      liquidationPx: string | null
      leverage: { type: 'cross' | 'isolated'; value: number }
    }
  }[]
}

export interface StopOrder {
  coin: string
  triggerPx: number
  oid: number
}

export function normalize(
  data: ClearinghouseLike,
  ctx: { connectionId: string; mode: Mode; stops: StopOrder[]; asOf: number },
): AccountSnapshot {
  const positions: Position[] = []
  for (const { position: p } of data.assetPositions) {
    const signed = Number(p.szi)
    if (!signed) continue
    const size = Math.abs(signed)
    const side = signed > 0 ? 'long' : 'short'
    // Mark price isn't in clearinghouseState directly; position value / size is the marked price.
    const markPrice = Number(p.positionValue) / size
    const liquidationPrice = p.liquidationPx === null ? null : Number(p.liquidationPx)
    positions.push({
      connectionId: ctx.connectionId,
      venue: 'hyperliquid',
      mode: ctx.mode,
      symbol: p.coin,
      instrument: p.coin,
      side,
      size,
      entryPrice: Number(p.entryPx),
      markPrice,
      unrealizedPnlUsd: Number(p.unrealizedPnl),
      returnOnMargin: Number(p.returnOnEquity),
      leverage: p.leverage.value,
      marginMode: p.leverage.type,
      liquidationPrice,
      liquidationDistancePct: liquidationDistancePct(side, markPrice, liquidationPrice),
      stopPrice: ctx.stops.find((s) => s.coin === p.coin)?.triggerPx ?? null,
      asOf: ctx.asOf,
    })
  }
  return {
    connectionId: ctx.connectionId,
    venue: 'hyperliquid',
    mode: ctx.mode,
    accountValueUsd: Number(data.marginSummary.accountValue),
    positions,
    asOf: ctx.asOf,
  }
}
