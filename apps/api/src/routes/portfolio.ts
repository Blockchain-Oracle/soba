import { HISTORY_RANGES, ModeSchema } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { liveConnections } from '../connections/repo'
import { portfolioHistory } from '../history/history'
import { liveFor } from '../live/user-live'
import { getViewMode } from '../settings'
import type { AuthedEnv } from './middleware'

export const portfolio = new Hono<AuthedEnv>()

/**
 * Everything the user holds in the mode they're viewing. Reads live data when
 * it flows; otherwise starts the apps' streams for a moment (they linger a
 * minute, so the dashboard's own socket picks up where this leaves off).
 */
portfolio.get('/', async (c) => {
  return c.json(await liveFor(c.get('userId')).readPortfolio())
})

/** Which coins each of your trading apps lists (Markets' logos, the ticket's app picker). */
portfolio.get('/listings', async (c) => {
  return c.json({ apps: await liveFor(c.get('userId')).readListings() })
})

/** Value and PnL over a range (1d, 1w, 1m, all), on one grid for the chart. */
portfolio.get('/history', async (c) => {
  const range = z.enum(HISTORY_RANGES).safeParse(c.req.query('range') ?? '1d')
  if (!range.success) return c.json({ error: 'Range is one of 1d, 1w, 1m, all.' }, 400)
  const requestedMode = ModeSchema.optional().safeParse(c.req.query('mode'))
  if (!requestedMode.success) return c.json({ error: 'Unknown world.' }, 400)
  const userId = c.get('userId')
  const live = liveFor(userId)
  const [connections, savedMode] = await Promise.all([liveConnections(userId), getViewMode(userId)])
  const mode = requestedMode.data ?? savedMode
  return c.json(
    await portfolioHistory({
      connections,
      mode,
      range: range.data,
      live: live.isRunning && mode === live.viewMode ? live.liveValues() : undefined,
    }),
  )
})
