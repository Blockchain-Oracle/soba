import { CALLS, type TelegramDto } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { callEvents } from '../calls/events'
import { parsingAvailable } from '../calls/parse'
import {
  follow,
  followedSources,
  getCall,
  getSource,
  recentCalls,
  scorecards,
  setCallerMuted,
  settleCall,
  sourceUrl,
  unfollow,
} from '../calls/repo'
import { refreshStatus } from '../calls/status'
import { env } from '../env'
import { botUsername, send } from '../telegram/api'
import { sendPanel } from '../telegram/panels'
import { createLinkCode, linkForUser, unlinkTelegram, updateLink } from '../telegram/repo'
import { summaryText } from '../telegram/summary'
import type { AuthedEnv } from './middleware'

/** Telegram on the website: link the bot, consent and delivery settings, calls and each caller's record. */
export const telegramRoutes = new Hono<AuthedEnv>()

telegramRoutes.get('/', async (c) => {
  const link = await linkForUser(c.get('userId'))
  const body: TelegramDto = {
    available: Boolean(env.TELEGRAM_BOT_TOKEN),
    parsing: parsingAvailable(),
    botUsername: botUsername(),
    linked: link
      ? {
          username: link.username,
          name: link.name,
          linkedAt: link.linkedAt.getTime(),
          consent: link.consentAt !== null,
          receipts: link.receipts,
          alerts: link.alerts,
          dailySummary: link.dailySummary,
          summaryHour: link.summaryHour,
          timeZone: link.timeZone,
        }
      : null,
  }
  return c.json(body)
})

/** A one-time deep link that opens the bot and links this account. */
telegramRoutes.post('/link', async (c) => {
  if (c.get('guest')) return c.json({ error: 'Sign up to get alerts in Telegram.' }, 403)
  const bot = botUsername()
  if (!bot) return c.json({ error: 'The Telegram bot isn’t running on this server.' }, 503)
  const code = await createLinkCode(c.get('userId'))
  return c.json({ url: `https://t.me/${bot}?start=${code}`, expiresAt: Date.now() + CALLS.linkCodeTtlMs })
})

telegramRoutes.delete('/', async (c) => {
  const userId = c.get('userId')
  const link = await linkForUser(userId)
  if (!(await unlinkTelegram(userId))) return c.json({ error: 'Telegram isn’t linked.' }, 404)
  if (link)
    await send(link.chatId, 'Unlinked from Sōba. Your calls stop here; link again from the website any time.')
  return c.json({ ok: true })
})

const SettingsSchema = z.object({
  consent: z.boolean().optional(),
  receipts: z.boolean().optional(),
  alerts: z.boolean().optional(),
  dailySummary: z.boolean().optional(),
  summaryHour: z
    .number()
    .int()
    .refine((h) => (CALLS.summaryHours as readonly number[]).includes(h))
    .optional(),
  timeZone: z.string().max(64).optional(),
})

telegramRoutes.put('/settings', async (c) => {
  const userId = c.get('userId')
  const body = SettingsSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Check the settings.' }, 400)
  const { consent, timeZone, ...rest } = body.data
  if (timeZone) {
    try {
      new Intl.DateTimeFormat('en', { timeZone })
    } catch {
      return c.json({ error: 'Unknown time zone.' }, 400)
    }
  }
  const updated = await updateLink(userId, {
    ...rest,
    ...(timeZone ? { timeZone } : {}),
    ...(consent === undefined ? {} : { consentAt: consent ? new Date() : null }),
  })
  if (!updated) return c.json({ error: 'Telegram isn’t linked.' }, 404)
  return c.json({ ok: true })
})

/** Send the daily summary now (to see what it looks like). */
telegramRoutes.post('/summary', async (c) => {
  const userId = c.get('userId')
  const link = await linkForUser(userId)
  if (!link) return c.json({ error: 'Telegram isn’t linked.' }, 404)
  // The day as a picture, as the daily one is sent; the text if the picture can't go.
  const sent =
    (await sendPanel(link.chatId, userId, 'today')) ||
    Boolean(await send(link.chatId, await summaryText(userId)))
  return sent ? c.json({ ok: true }) : c.json({ error: 'Telegram didn’t take the message.' }, 502)
})

// ── Calls ──────────────────────────────────────────────────────────────

export const callRoutes = new Hono<AuthedEnv>()

callRoutes.get('/', async (c) => {
  const userId = c.get('userId')
  const [calls, cards, sources] = await Promise.all([
    recentCalls(userId),
    scorecards(userId),
    followedSources(userId),
  ])
  return c.json({
    calls,
    scorecards: cards,
    channels: sources.map((s) => ({ id: s.id, title: s.title, url: sourceUrl(s), botAdmin: s.botAdmin })),
  })
})

callRoutes.post('/:id/ignore', async (c) => {
  const userId = c.get('userId')
  const call = await getCall(c.req.param('id'))
  if (!call || call.userId !== userId) return c.json({ error: 'Call not found.' }, 404)
  const settled = await settleCall(call.id, 'ignored')
  if (!settled) return c.json({ error: 'That call already moved on.' }, 409)
  await refreshStatus(settled)
  callEvents.emit('changed', { userId })
  return c.json({ ok: true })
})

/** Mute or unmute a channel's calls: still read and scored, shown nowhere while muted. */
const MuteSchema = z.object({ muted: z.boolean() })
callRoutes.post('/channels/:id/mute', async (c) => {
  const body = MuteSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Say whether to mute.' }, 400)
  if (!(await setCallerMuted(c.get('userId'), c.req.param('id'), body.data.muted)))
    return c.json({ error: 'You don’t get calls from that channel.' }, 404)
  callEvents.emit('changed', { userId: c.get('userId') })
  return c.json({ ok: true })
})

/** Follow a channel the bot reads: its calls then come to this user's glasses and Telegram. */
callRoutes.post('/channels/:id/follow', async (c) => {
  const source = await getSource(c.req.param('id'))
  if (!source) return c.json({ error: 'That channel isn’t known here.' }, 404)
  if (!source.botAdmin) return c.json({ error: 'Sōba doesn’t read that channel by itself.' }, 409)
  await follow(c.get('userId'), source.id)
  callEvents.emit('changed', { userId: c.get('userId') })
  return c.json({ ok: true })
})

callRoutes.delete('/channels/:id', async (c) => {
  if (!(await unfollow(c.get('userId'), c.req.param('id'))))
    return c.json({ error: 'Not following that channel.' }, 404)
  return c.json({ ok: true })
})
