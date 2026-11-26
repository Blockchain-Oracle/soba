'use client'

import {
  ACTIONS,
  type Action,
  availability,
  networkOf,
  type PortfolioConnection,
  PROVIDER,
  type VenueId,
} from '@soba/core'
import { usePortfolio } from './queries'

export function canOn(conn: PortfolioConnection, action: Action) {
  return availability(conn.venue, networkOf(conn.mode), action, conn.login, 'web')
}
export function useCan(action: Action, connectionId?: string) {
  const portfolio = usePortfolio('me')
  const conn = portfolio.data?.connections.find((c) => c.connectionId === connectionId)
  return conn ? canOn(conn, action) : null
}
/** Keep blocked logins selectable; selecting another account is a user decision. */
export function appsFor(connections: PortfolioConnection[], action: Action) {
  return connections.filter((c) => tabsFor(c.venue).includes(action))
}
export function tabsFor(app: VenueId) {
  return ACTIONS.filter((a) => PROVIDER[app].actions.includes(a))
}
export function loginStatus(conn: PortfolioConnection) {
  const action =
    conn.venue === 'polymarket'
      ? 'bet'
      : ['gram', 'trust'].includes(conn.venue)
        ? 'send'
        : conn.venue === 'coinbase'
          ? 'swap'
          : 'open'
  const result = canOn(conn, action)
  return result.allowed ? null : result.condition
}
