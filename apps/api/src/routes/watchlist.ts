import { ALERTS, GlassesSettingsSchema, type WatchCandidate, type WatchItem } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { directionFor } from '../alerts/rules'
import { hub } from '../gateway/hub'
import { peekLive } from '../live/user-live'
import { coins } from '../market/coins'
import { lookupMarket, searchMarkets } from '../market/markets'
import { getAlertPrefs, setGlassesSettings, setMuted } from '../settings'
import { intentAvailable } from '../voice/intent'
import { speechAvailable } from '../voice/stt'
import { readQuotes } from '../watchlist/quotes'
import {
  addPriceAlert,
  addWatchItem,
  listWatchlist,
  rearmPriceAlert,
  removePriceAlert,
  removeWatchItem,
} from '../watchlist/repo'
import type { AuthedEnv } from './middleware'

/**
 * The watchlist (coins and markets the glasses show), its one-time price
 * alerts, the alert rules for positions, action sizes, and mute.
 */
export const watchlistRoutes = new Hono<AuthedEnv>()

/** Tell a running engine (glasses or an open dashboard) to pick up the change now. */
async function refreshLive(userId: string): Promise<void> {
  await peekLive(userId)
    ?.watchlistChanged()
    .catch(() => {})
}

watchlistRoutes.get('/', async (c) => {
  const items = await listWatchlist(c.get('userId'))
  return c.json({ items, quotes: await readQuotes(items) })
})

/** Coins (Hyperliquid) and open markets (Polymarket) matching the words. Either may fail alone. */
watchlistRoutes.get('/search', async (c) => {
  const q = (c.req.query('q') ?? '').slice(0, 80)
  const [coinHits, marketHits] = await Promise.all([
    coins.search(q).catch(() => []),
    searchMarkets(q).catch(() => []),
  ])
  const results: WatchCandidate[] = [
    ...coinHits.map((hit) => ({ kind: 'coin' as const, symbol: hit.symbol, price: hit.price })),
    ...marketHits,
  ]
  return c.json({ results })
})

const AddSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('coin'), symbol: z.string().min(1).max(30) }),
  z.object({ kind: z.literal('market'), tokenId: z.string().regex(/^\d+$/) }),
])

watchlistRoutes.post('/', async (c) => {
  const userId = c.get('userId')
  const body = AddSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Pick a coin or a market.' }, 400)
  const items = await listWatchlist(userId)
  if (items.length >= ALERTS.maxWatchItems) {
    return c.json({ error: `Keep it to ${ALERTS.maxWatchItems}: the glasses show them all.` }, 400)
  }
  let candidate: WatchCandidate | null
  if (body.data.kind === 'coin') {
    const symbol = body.data.symbol.toUpperCase()
    candidate = (await coins.isListed(symbol)) ? { kind: 'coin', symbol, price: null } : null
    if (!candidate) return c.json({ error: `${symbol} isn’t listed on Hyperliquid.` }, 400)
  } else {
    candidate = await lookupMarket(body.data.tokenId).catch(() => null)
    if (!candidate) return c.json({ error: 'That market is closed or couldn’t be found.' }, 400)
  }
  await addWatchItem(userId, candidate)
  await refreshLive(userId)
  return c.json({ ok: true })
})

watchlistRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId')
  if (!(await removeWatchItem(userId, c.req.param('id'))))
    return c.json({ error: 'Not on your watchlist.' }, 404)
  await refreshLive(userId)
  return c.json({ ok: true })
})

/** Today's price of one watched item, to set an alert's direction (and refuse a line it already crossed). */
async function priceNow(item: WatchItem): Promise<number | null> {
  const [quote] = await readQuotes([item])
  return quote?.price ?? null
}

watchlistRoutes.post('/:id/alerts', async (c) => {
  const userId = c.get('userId')
  const item = (await listWatchlist(userId)).find((i) => i.id === c.req.param('id'))
  if (!item) return c.json({ error: 'Not on your watchlist.' }, 404)
  // Coins in USD; markets in cents on the website, stored as a price (0–1).
  const schema =
    item.kind === 'coin'
      ? z.object({ value: z.number().positive().finite() })
      : z.object({ value: z.number().gt(0).lt(1) })
  const body = schema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) {
    return c.json({ error: item.kind === 'coin' ? 'Enter a price.' : 'Enter odds between 1¢ and 99¢.' }, 400)
  }
  if (item.alerts.length >= ALERTS.maxRulesPerItem) {
    return c.json({ error: `At most ${ALERTS.maxRulesPerItem} alerts each.` }, 400)
  }
  const price = await priceNow(item)
  if (price === null) return c.json({ error: 'No price yet. Try again in a moment.' }, 503)
  if (body.data.value === price)
    return c.json({ error: 'That’s the price now. Pick a line above or below.' }, 400)
  await addPriceAlert(userId, item.id, directionFor(body.data.value, price), body.data.value)
  await refreshLive(userId)
  return c.json({ ok: true })
})

watchlistRoutes.delete('/alerts/:alertId', async (c) => {
  const userId = c.get('userId')
  if (!(await removePriceAlert(userId, c.req.param('alertId'))))
    return c.json({ error: 'Alert not found.' }, 404)
  await refreshLive(userId)
  return c.json({ ok: true })
})

/** Turn a fired alert back on; its direction is re-read against today's price. */
watchlistRoutes.post('/alerts/:alertId/rearm', async (c) => {
  const userId = c.get('userId')
  const alertId = c.req.param('alertId')
  const item = (await listWatchlist(userId)).find((i) => i.alerts.some((a) => a.id === alertId))
  const alert = item?.alerts.find((a) => a.id === alertId)
  if (!item || !alert) return c.json({ error: 'Alert not found.' }, 404)
  const price = await priceNow(item)
  if (price === null) return c.json({ error: 'No price yet. Try again in a moment.' }, 503)
  await rearmPriceAlert(userId, alertId, directionFor(alert.value, price))
  await refreshLive(userId)
  return c.json({ ok: true })
})

// ── Alert rules, action sizes, mute (under /api/me) ─────────────────────────

export const alertSettingsRoutes = new Hono<AuthedEnv>()

/** The settings, plus whether voice works on this server (it needs its speech and OpenAI keys). */
const withVoice = async (userId: string) => ({
  ...(await getAlertPrefs(userId)),
  voice: speechAvailable() && intentAvailable(),
})

alertSettingsRoutes.get('/', async (c) => c.json(await withVoice(c.get('userId'))))

alertSettingsRoutes.put('/', async (c) => {
  const userId = c.get('userId')
  const body = GlassesSettingsSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'Check the settings.' }, 400)
  await setGlassesSettings(userId, body.data)
  await peekLive(userId)
    ?.prefsChanged()
    .catch(() => {})
  return c.json(await withVoice(userId))
})

alertSettingsRoutes.put('/mute', async (c) => {
  const userId = c.get('userId')
  const body = z.object({ on: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Send on: true or false.' }, 400)
  const live = peekLive(userId)
  // A running engine updates the lens and every tab itself; otherwise just the tabs.
  const until = live?.isRunning ? await live.mute(body.data.on) : await setMuted(userId, body.data.on)
  if (!live?.isRunning) hub.publishPrefs(userId, until)
  return c.json({ mutedUntil: until })
})
