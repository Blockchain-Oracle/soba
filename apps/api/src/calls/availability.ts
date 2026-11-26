import { availability, type Condition, networkOf, PROVIDER } from '@soba/core'
import { liveFor } from '../live/user-live'

/** Also works when the glasses are off: a socket is never evidence of trading permission. */
export async function callConditions(userId: string): Promise<Condition[]> {
  const portfolio = await liveFor(userId).readPortfolio()
  const apps = portfolio.connections.filter((c) => PROVIDER[c.venue].actions.includes('copy-call'))
  if (!apps.length) {
    const result = availability(
      'hyperliquid',
      networkOf(portfolio.mode),
      'copy-call',
      { state: 'none', allows: [], warnings: [] },
      'telegram',
    )
    return result.condition ? [result.condition] : []
  }
  return apps.flatMap((c) => {
    const result = availability(c.venue, networkOf(c.mode), 'copy-call', c.login, 'telegram')
    return result.condition ? [result.condition] : []
  })
}
