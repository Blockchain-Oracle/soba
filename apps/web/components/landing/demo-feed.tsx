'use client'

import type { Card, Portfolio, Ticker } from '@soba/core'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { API_ORIGIN } from '@/lib/config'

/**
 * The public demo, live: real public accounts (a Hyperliquid trader and a
 * Polymarket trader), read-only. The server renders the first numbers; one
 * socket keeps the portfolio, the glasses deck and the market strip moving.
 * Messages are read without a schema library so the landing page stays light.
 */

export interface DemoSnapshot {
  portfolio: Portfolio | null
  cards: Card[]
  ticker: Ticker | null
}

interface DemoFeed extends DemoSnapshot {
  /** The socket is open and data is streaming. */
  live: boolean
}

const DemoContext = createContext<DemoFeed>({ portfolio: null, cards: [], ticker: null, live: false })

const RECONNECT_MS = [1_000, 3_000, 10_000]

export function DemoFeedProvider({ initial, children }: { initial: DemoSnapshot; children: ReactNode }) {
  const [state, setState] = useState<DemoFeed>({ ...initial, live: false })

  useEffect(() => {
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    let stopped = false

    const open = () => {
      if (stopped || document.hidden) return
      socket = new WebSocket(`${API_ORIGIN.replace(/^http/, 'ws')}/ws/demo`)
      socket.onopen = () => {
        attempt = 0
        setState((s) => ({ ...s, live: true }))
      }
      socket.onmessage = (event) => {
        let message: { t?: string; portfolio?: Portfolio; cards?: Card[]; ticker?: Ticker }
        try {
          message = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (message.t === 'portfolio' && message.portfolio) {
          const portfolio = message.portfolio
          setState((s) => ({ ...s, portfolio }))
        } else if (message.t === 'deck' && Array.isArray(message.cards)) {
          const cards = message.cards
          setState((s) => ({ ...s, cards }))
        } else if (message.t === 'ticker' && message.ticker) {
          const ticker = message.ticker
          setState((s) => ({ ...s, ticker }))
        }
      }
      socket.onclose = () => {
        setState((s) => ({ ...s, live: false }))
        if (stopped || document.hidden) return
        retry = setTimeout(open, RECONNECT_MS[Math.min(attempt++, RECONNECT_MS.length - 1)])
      }
    }

    // A hidden tab lets go of the stream (the shared demo then rests); it picks up on return.
    const onVisibility = () => {
      if (document.hidden) socket?.close()
      else if (!socket || socket.readyState === WebSocket.CLOSED) open()
    }

    open()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      if (retry) clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisibility)
      socket?.close()
    }
  }, [])

  return <DemoContext.Provider value={state}>{children}</DemoContext.Provider>
}

export function useDemoFeed(): DemoFeed {
  return useContext(DemoContext)
}

/** What each lens card is, for the controls' names. */
export const STORY_LABEL: Partial<Record<Card['kind'], string>> = {
  session: 'the session',
  position: 'the top position',
  prediction: 'a bet',
}
