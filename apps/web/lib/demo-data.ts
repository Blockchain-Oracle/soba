import type { Card, Portfolio, Ticker } from '@soba/core'
import { API_ORIGIN } from './config'

/** The landing page re-reads the demo this often (seconds); the socket takes over in the browser. */
const REVALIDATE_S = 30

async function read<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_ORIGIN}${path}`, {
      next: { revalidate: REVALIDATE_S },
      signal: AbortSignal.timeout(6_000),
    })
    return response.ok ? ((await response.json()) as T) : null
  } catch {
    // The API may be unreachable (a build without it): the page renders its empty states.
    return null
  }
}

/** The public demo's numbers for the first paint (server side). */
export async function loadDemo(): Promise<{
  portfolio: Portfolio | null
  cards: Card[]
  ticker: Ticker | null
}> {
  const [portfolio, deck, ticker] = await Promise.all([
    read<Portfolio>('/api/demo/portfolio'),
    read<{ cards: Card[] }>('/api/demo/deck'),
    read<Ticker>('/api/demo/ticker'),
  ])
  return { portfolio, cards: deck?.cards ?? [], ticker }
}
