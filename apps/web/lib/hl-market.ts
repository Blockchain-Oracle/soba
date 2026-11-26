'use client'

import { HttpTransport, InfoClient, SubscriptionClient, WebSocketTransport } from '@nktkas/hyperliquid'
import type { Mode } from '@soba/core'
import { useEffect, useState } from 'react'

/**
 * Hyperliquid's public market data for the trade page, read by the browser
 * straight from Hyperliquid (Live = mainnet, Practice = Testnet): the order
 * book, the trades, candles and the coin's stats. Public data from the
 * visitor's own connection is the fastest path and costs Sōba's server
 * nothing (Hyperliquid's limits are per IP). One socket per network, shared
 * by every panel on the page; each subscription is dropped when its panel goes.
 */

const TESTNET: Record<Mode, boolean> = { live: false, test: true }
const sockets: Partial<Record<Mode, SubscriptionClient>> = {}
const infos: Partial<Record<Mode, InfoClient>> = {}

function socket(mode: Mode): SubscriptionClient {
  sockets[mode] ??= new SubscriptionClient({
    transport: new WebSocketTransport({ isTestnet: TESTNET[mode] }),
  })
  return sockets[mode]
}
function rest(mode: Mode): InfoClient {
  infos[mode] ??= new InfoClient({ transport: new HttpTransport({ isTestnet: TESTNET[mode] }) })
  return infos[mode]
}

export const CANDLE_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const
export type CandleInterval = (typeof CANDLE_INTERVALS)[number]
const INTERVAL_MS: Record<CandleInterval, number> = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 3_600_000,
  '4h': 4 * 3_600_000,
  '1d': 86_400_000,
}
/** Candles loaded for the chart: enough to scroll back a while, far under the 5,000 cap. */
const CANDLES_SHOWN = 300

export interface Candle {
  /** Open time, ms. */
  t: number
  o: number
  h: number
  l: number
  c: number
  /** Volume in the coin. */
  v: number
}

export interface BookLevel {
  price: number
  size: number
  orders: number
}

export interface Book {
  bids: BookLevel[]
  asks: BookLevel[]
  at: number
}

export interface Trade {
  id: number
  price: number
  size: number
  side: 'buy' | 'sell'
  at: number
}

/** A perp's live stats: prices, funding, open interest, the day's volume. */
export interface AssetStats {
  mark: number
  oracle: number
  mid: number | null
  prevDay: number
  fundingHourly: number
  openInterest: number
  dayVolumeUsd: number
}

/** Start a subscription; the returned cleanup unsubscribes, even if it is still starting. */
function listen(start: Promise<{ unsubscribe: () => Promise<void> }>): () => void {
  let sub: { unsubscribe: () => Promise<void> } | null = null
  let gone = false
  start
    .then((s) => {
      if (gone) void s.unsubscribe().catch(() => {})
      else sub = s
    })
    .catch(() => {})
  return () => {
    gone = true
    void sub?.unsubscribe().catch(() => {})
  }
}

/** The last CANDLES_SHOWN candles, then each new tick folded into the newest one. */
export function useCandles(symbol: string, mode: Mode, interval: CandleInterval) {
  const [candles, setCandles] = useState<Candle[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let gone = false
    setCandles(null)
    setError(false)
    const end = Date.now()
    rest(mode)
      .candleSnapshot({
        coin: symbol,
        interval,
        startTime: end - CANDLES_SHOWN * INTERVAL_MS[interval],
        endTime: end,
      })
      .then((rows) => {
        if (gone) return
        setCandles(rows.map((k) => ({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v })))
      })
      .catch(() => !gone && setError(true))
    return () => {
      gone = true
    }
  }, [symbol, mode, interval])
  useEffect(
    () =>
      listen(
        socket(mode).candle({ coin: symbol, interval }, (k) => {
          const next: Candle = { t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v }
          setCandles((list) => {
            if (!list) return list
            const last = list[list.length - 1]
            if (last && last.t === next.t) return [...list.slice(0, -1), next]
            if (last && next.t < last.t) return list
            return [...list.slice(-(CANDLES_SHOWN - 1)), next]
          })
        }),
      ),
    [symbol, mode, interval],
  )
  return { candles, error }
}

/** The order book, aggregated to `sigFigs` significant figures (null = every tick). */
export function useBook(symbol: string, mode: Mode, sigFigs: 2 | 3 | 4 | 5 | null) {
  const [book, setBook] = useState<Book | null>(null)
  useEffect(() => {
    setBook(null)
    return listen(
      socket(mode).l2Book({ coin: symbol, nSigFigs: sigFigs }, (event) => {
        const level = (l: { px: string; sz: string; n: number }) => ({
          price: +l.px,
          size: +l.sz,
          orders: l.n,
        })
        setBook({ bids: event.levels[0].map(level), asks: event.levels[1].map(level), at: event.time })
      }),
    )
  }, [symbol, mode, sigFigs])
  return book
}

/** The latest trades, newest first. */
export function useTrades(symbol: string, mode: Mode, keep = 40) {
  const [trades, setTrades] = useState<Trade[]>([])
  useEffect(() => {
    setTrades([])
    return listen(
      socket(mode).trades({ coin: symbol }, (rows) => {
        const next = rows.map((r) => ({
          id: r.tid,
          price: +r.px,
          size: +r.sz,
          side: r.side === 'B' ? ('buy' as const) : ('sell' as const),
          at: r.time,
        }))
        setTrades((list) => [...next.reverse(), ...list].slice(0, keep))
      }),
    )
  }, [symbol, mode, keep])
  return trades
}

/** Mark, oracle, funding, open interest and the day's volume, live. */
export function useAssetStats(symbol: string, mode: Mode) {
  const [stats, setStats] = useState<AssetStats | null>(null)
  useEffect(() => {
    setStats(null)
    return listen(
      socket(mode).activeAssetCtx({ coin: symbol }, ({ ctx }) => {
        setStats({
          mark: +ctx.markPx,
          oracle: +ctx.oraclePx,
          mid: ctx.midPx === null ? null : +ctx.midPx,
          prevDay: +ctx.prevDayPx,
          fundingHourly: +ctx.funding,
          openInterest: +ctx.openInterest,
          dayVolumeUsd: +ctx.dayNtlVlm,
        })
      }),
    )
  }, [symbol, mode])
  return stats
}

/** Funding settles on the hour: the time to the next one. */
export function nextFundingIn(now = Date.now()): string {
  const left = 3_600_000 - (now % 3_600_000)
  const m = Math.floor(left / 60_000)
  const s = Math.floor((left % 60_000) / 1000)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
