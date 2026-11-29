import { randomUUID } from 'node:crypto'
import { VENUES } from '@soba/core'
import {
  type Bot,
  type CallbackQueryContext,
  type Context,
  GrammyError,
  InlineKeyboard,
  InputFile,
} from 'grammy'
import type { Message, User } from 'grammy/types'
import { callEvents } from '../calls/events'
import { parsingAvailable } from '../calls/parse'
import {
  follow,
  followers,
  getCall,
  getSource,
  type SourceInput,
  setCallerMuted,
  settleCall,
  upsertSource,
} from '../calls/repo'
import { receiveCall } from '../calls/service'
import { refreshStatus } from '../calls/status'
import { startDemo } from '../demo/start'
import { env } from '../env'
import { mintJoinCode } from '../gateway/join'
import { liveFor } from '../live/user-live'
import type { FundAction } from '../money/fund'
import { rateLimiter } from '../net/client-ip'
import { guestsFull } from '../sandbox/limits'
import { createGuest } from '../try/lease'
import { guestTurn } from '../voice/session'
import { html, send, setBotUsername } from './api'
import { answerInChat, confirmInChat, hearVoiceNote, looksLikeCall } from './ask'
import { telegramClient } from './client'
import { depositCaption } from './handoff'
import {
  DEPOSIT_NETWORKS,
  depositFor,
  moneyFor,
  type Panel,
  type PanelId,
  panelFor,
  sendBanner,
  sendPanel,
  sendPicture,
  settingsPanel,
} from './panels'
import { syncBotProfile } from './profile'
import { depositCard, howToCard, welcomeCard } from './render/cards'
import { png } from './render/draw'
import {
  consumeLinkCode,
  isAnonymousUser,
  linkForTelegramUser,
  linkForUser,
  linkTelegram,
  updateLink,
} from './repo'
import { SHORTCUT_CALLBACK } from './shortcuts'

/**
 * @soba1_bot: links a Telegram account to Sōba, and turns calls into glasses
 * cards. Calls arrive three ways: forwarded or typed in the private chat; by
 * tagging the bot under a call in any group (guest mode, Bot API 10); or posted
 * in a channel that made the bot an admin. Shortcut proposals can also be
 * approved here; automatic shortcuts follow the user's saved rules.
 */

/** Telegram photos are JPEGs; skip anything bigger than this. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024

export const TELEGRAM_WEBHOOK_PATH = '/api/telegram-webhook'
const ALLOWED_UPDATES = [
  'message',
  'callback_query',
  'channel_post',
  'edited_channel_post',
  'my_chat_member',
  'guest_message',
] as const

const WEBSITE = () => env.WEB_ORIGIN.replace(/\/$/, '')
const API_ORIGIN = () => env.API_ORIGIN.replace(/\/$/, '')
/**
 * Someone new: the same two choices as every
 * surface. Sign in (then this chat links from the website's Telegram page),
 * or Try: Sōba's practice accounts lent to you on the website, no sign-up.
 */
const connectKeyboard = () =>
  new InlineKeyboard()
    .text('Try free', 'try:start')
    .url('Sign in', `${WEBSITE()}/signin?next=${encodeURIComponent('/app/settings?tab=telegram')}`)

/** A link that opens this demo account on the website, signed in (single use, ten minutes). */
const openOnWebsite = (userId: string) => `${API_ORIGIN()}/api/open/${mintJoinCode(userId).code}`

/** Calls being copied from this chat right now (a double tap must not send twice). */
const copying = new Set<string>()

/** Telegram users starting a demo account here: one at a time each, a few an hour. */
const tryStarting = new Set<string>()
const tryStarts = rateLimiter(3, 60 * 60_000)

/** One question before reading calls: who reads them, and what's kept. /privacy repeats it. */
const CONSENT_TEXT =
  '<b>Can I read the calls you send me?</b>\nOpenAI turns each one into a trade ticket. Only the ticket is kept (coin, side, entry, stop, targets), never your message.'

/** /help's caption, under the picture of the three ways. */
const HOW_TO = (bot: string) =>
  `<b>Send me calls three ways</b>\nForward one here · reply to one in a group and mention @${bot} · add me to your channel as admin.\nEach reaches your glasses; copy it there or here.\n\n<b>Or ask me</b>\nType it or send a voice note: “how am I doing”, “top up practice”.`

const consentKeyboard = () => new InlineKeyboard().text('Allow', 'consent:yes').text('Not now', 'consent:no')

const fullName = (u: User) => [u.first_name, u.last_name].filter(Boolean).join(' ')

/** The daily picture's hours, in the person's time zone (Settings cycles through them). */
const SUMMARY_HOURS = [7, 8, 9, 12, 18, 20, 21, 22]

/** Telegram refuses an edit that changes nothing; that's fine. */
const notModified = (error: unknown) => {
  if (error instanceof GrammyError && /not modified/i.test(error.description)) return
  console.warn(`[telegram] panel edit failed: ${String(error).slice(0, 120)}`)
}

let bot: Bot | null = null

export function getBot(): Bot | null {
  const client = telegramClient()
  if (!client) return null
  bot ??= build(client)
  return bot
}

/** Who posted the call, and when (a forward keeps the original). */
function originOf(msg: Message): {
  source: SourceInput | null
  title: string
  postedAt: Date
  forwarded: boolean
} {
  const origin = msg.forward_origin
  if (!origin) {
    const author = msg.sender_chat
      ? {
          id: String(msg.sender_chat.id),
          kind: 'channel' as const,
          title: msg.sender_chat.title ?? 'a channel',
          username: 'username' in msg.sender_chat ? (msg.sender_chat.username ?? null) : null,
        }
      : null
    return {
      source: author,
      title: author?.title ?? 'you',
      postedAt: new Date(msg.date * 1000),
      forwarded: false,
    }
  }
  const postedAt = new Date(origin.date * 1000)
  switch (origin.type) {
    case 'channel':
      return {
        source: {
          id: String(origin.chat.id),
          kind: 'channel',
          title: origin.chat.title ?? 'a channel',
          username: origin.chat.username ?? null,
        },
        title: origin.chat.title ?? 'a channel',
        postedAt,
        forwarded: true,
      }
    case 'chat': {
      const chat = origin.sender_chat
      const title = 'title' in chat && chat.title ? chat.title : 'a group'
      return {
        source: {
          id: String(chat.id),
          kind: 'group',
          title,
          username: 'username' in chat ? (chat.username ?? null) : null,
        },
        title,
        postedAt,
        forwarded: true,
      }
    }
    case 'user':
      return {
        source: {
          id: `user:${origin.sender_user.id}`,
          kind: 'user',
          title: fullName(origin.sender_user),
          username: origin.sender_user.username ?? null,
        },
        title: fullName(origin.sender_user),
        postedAt,
        forwarded: true,
      }
    case 'hidden_user':
      return {
        source: {
          id: `hidden:${origin.sender_user_name}`,
          kind: 'hidden',
          title: origin.sender_user_name,
          username: null,
        },
        title: origin.sender_user_name,
        postedAt,
        forwarded: true,
      }
  }
}

/** The biggest version of a photo in the message, as base64 for the reader (charts, screenshots of calls). */
async function photoOf(b: Bot, msg: Message): Promise<{ data: string; mediaType: 'image/jpeg' } | undefined> {
  const photo = msg.photo?.at(-1)
  if (!photo || (photo.file_size ?? 0) > MAX_PHOTO_BYTES) return undefined
  try {
    const file = await b.api.getFile(photo.file_id)
    if (!file.file_path) return undefined
    const response = await fetch(
      `https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${file.file_path}`,
      {
        signal: AbortSignal.timeout(15_000),
      },
    )
    if (!response.ok) return undefined
    return { data: Buffer.from(await response.arrayBuffer()).toString('base64'), mediaType: 'image/jpeg' }
  } catch {
    return undefined
  }
}

function build(b: Bot): Bot {
  const help = async (chatId: string, userId: string | null) =>
    sendPicture(
      chatId,
      howToCard(userId ? (await liveFor(userId).readPortfolio()).mode : 'live'),
      HOW_TO(b.botInfo?.username ?? 'soba1_bot'),
    )

  b.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private' || !ctx.from) return
    const code = ctx.match.trim()
    if (code) {
      const userId = await consumeLinkCode(code)
      if (!userId) {
        await ctx.reply('That link has expired. Connect Telegram again to get a fresh link.', {
          parse_mode: 'HTML',
          reply_markup: connectKeyboard(),
        })
        return
      }
      // A demo account never takes over a chat that already belongs to a member's Sōba.
      const existing = await linkForTelegramUser(String(ctx.from.id))
      if (
        existing &&
        existing.userId !== userId &&
        !(await isAnonymousUser(existing.userId)) &&
        (await isAnonymousUser(userId))
      ) {
        await ctx.reply(
          'This Telegram is already linked to your own Sōba account, so the demo stays on the website. Sign in at usesoba.xyz to see it here.',
          { parse_mode: 'HTML' },
        )
        return
      }
      await linkTelegram(userId, {
        telegramUserId: String(ctx.from.id),
        chatId: String(ctx.chat.id),
        username: ctx.from.username ?? null,
        name: fullName(ctx.from),
      })
      const name = ctx.from.first_name || fullName(ctx.from) || 'there'
      await sendPicture(
        String(ctx.chat.id),
        welcomeCard(fullName(ctx.from) || name, (await liveFor(userId).readPortfolio()).mode),
        `<b>Welcome, ${html(name)}.</b> This chat is linked to your Sōba.\n\n${CONSENT_TEXT}`,
        consentKeyboard(),
      )
      await sendPanel(String(ctx.chat.id), userId)
      return
    }
    const link = await linkForTelegramUser(String(ctx.from.id))
    if (link) await sendPanel(String(ctx.chat.id), link.userId)
    else
      await sendBanner(
        String(ctx.chat.id),
        '<b>Sōba puts your trading on Even G2 glasses.</b>\nLink this chat to get your home, your day and trading calls here. Or tap Try free: a demo account is set up for you right here, nothing to sign up for.',
        connectKeyboard(),
      )
  })

  // Try free, from the chat: a demo account made for this Telegram (its own Hyperliquid Testnet,
  // the exchange demo seats), linked to this chat at once, and a link to open it on the website.
  b.callbackQuery('try:start', async (ctx) => {
    if (!ctx.from || ctx.chat?.type !== 'private') return
    const tgUser = String(ctx.from.id)
    const chatId = String(ctx.chat.id)
    const existing = await linkForTelegramUser(tgUser)
    if (existing) {
      await ctx.answerCallbackQuery().catch(() => {})
      await sendPanel(chatId, existing.userId)
      return
    }
    if (tryStarting.has(tgUser)) {
      await ctx.answerCallbackQuery({ text: 'Setting it up…' }).catch(() => {})
      return
    }
    if (!tryStarts(tgUser) || (await guestsFull())) {
      await ctx.answerCallbackQuery({
        text: 'Try is busy right now. Try again in a few minutes.',
        show_alert: true,
      })
      return
    }
    tryStarting.add(tgUser)
    try {
      await ctx.answerCallbackQuery({ text: 'Setting up your demo account…' }).catch(() => {})
      await ctx.replyWithChatAction('typing').catch(() => {})
      const guestId = await createGuest()
      const demo = await startDemo(guestId, { guest: true })
      // Linked meanwhile (signed in on the website while this was set up): theirs stays; the unused
      // demo account ends on its own.
      const meanwhile = await linkForTelegramUser(tgUser)
      if (meanwhile) {
        await sendPanel(chatId, meanwhile.userId)
        return
      }
      await linkTelegram(guestId, {
        telegramUserId: tgUser,
        chatId,
        username: ctx.from.username ?? null,
        name: fullName(ctx.from),
      })
      const apps = demo.apps.map((a) => VENUES[a.venue].name)
      const busy = demo.busy.map((v) => VENUES[v].name)
      const name = ctx.from.first_name || fullName(ctx.from) || 'there'
      await sendPicture(
        chatId,
        welcomeCard(fullName(ctx.from) || name, 'test'),
        [
          `<b>Your demo account is ready, ${html(name)}.</b>`,
          `${apps.length ? html(apps.join(', ')) : 'Demo apps'}, set up for you. Nothing here is real money.${busy.length ? ` ${html(busy.join(', '))} is busy; it joins when a seat frees up.` : ''}`,
          '',
          'Ask me “how am I doing”, send a voice note, or forward a trade call and copy it after the read-back. Open it on the website to see it on the glasses.',
          '',
          CONSENT_TEXT,
        ].join('\n'),
        consentKeyboard().row().url('Open it on the website', openOnWebsite(guestId)),
      )
      await sendPanel(chatId, guestId)
    } catch (error) {
      console.warn(`[telegram] try free failed: ${String(error).slice(0, 160)}`)
      await ctx.reply('Couldn’t set up a demo account just now. Try again in a minute.').catch(() => {})
    } finally {
      tryStarting.delete(tgUser)
    }
  })

  b.command('help', async (ctx) => {
    const link = ctx.from ? await linkForTelegramUser(String(ctx.from.id)) : null
    await help(String(ctx.chat.id), link?.userId ?? null)
  })

  // The home panel, and Settings, on request (Telegram asks every bot for /settings).
  for (const [command, panel] of [
    ['home', 'home'],
    ['calls', 'calls'],
    ['open', 'open'],
    ['today', 'today'],
    ['money', 'money'],
    ['settings', 'settings'],
  ] as const)
    b.command(command, async (ctx) => {
      if (ctx.chat.type !== 'private' || !ctx.from) return
      const link = await linkForTelegramUser(String(ctx.from.id))
      if (!link) {
        await ctx.reply('Sign in to link this chat to Sōba, or try Sōba first.', {
          reply_markup: connectKeyboard(),
        })
        return
      }
      await sendPanel(String(ctx.chat.id), link.userId, panel)
    })

  /** The person behind a panel tap, only from their own private chat. */
  const owner = async (ctx: CallbackQueryContext<Context>) => {
    const link = await linkForTelegramUser(String(ctx.from.id))
    if (!link || ctx.chat?.type !== 'private' || String(ctx.chat.id) !== link.chatId) {
      await ctx.answerCallbackQuery({ text: 'Open your own Sōba chat for this.' })
      return null
    }
    return link
  }
  /** The tapped message is a picture (a panel), not an answer's text. */
  const onPicture = (ctx: CallbackQueryContext<Context>) => {
    const msg = ctx.callbackQuery.message
    return Boolean(msg && 'photo' in msg && msg.photo)
  }
  /** Show a panel in the tapped message: picture, caption and buttons together (a new one under text). */
  const show = async (ctx: CallbackQueryContext<Context>, panel: Panel) => {
    if (!onPicture(ctx)) {
      await ctx.replyWithPhoto(new InputFile(await png(panel.picture), 'soba.png'), {
        caption: panel.caption,
        parse_mode: 'HTML',
        reply_markup: panel.keyboard,
      })
      return
    }
    await ctx
      .editMessageMedia(
        {
          type: 'photo',
          media: new InputFile(await png(panel.picture), 'soba.png'),
          caption: panel.caption,
          parse_mode: 'HTML',
        },
        { reply_markup: panel.keyboard },
      )
      .catch(notModified)
  }
  /** Change only the words and buttons (the picture stays). */
  const words = (ctx: CallbackQueryContext<Context>, caption: string, keyboard: InlineKeyboard) =>
    ctx.editMessageCaption({ caption, parse_mode: 'HTML', reply_markup: keyboard }).catch(notModified)

  b.callbackQuery(/^p:(home|open|today|calls|money|settings)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    await ctx.answerCallbackQuery()
    await show(ctx, await panelFor(link.userId, ctx.match[1] as PanelId))
  })

  // Settings switches, edited in place. The same fields as the website's Telegram settings.
  b.callbackQuery(/^ps:(consent|receipts|alerts|daily|hour|pause)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const what = ctx.match[1]
    if (what === 'consent') await updateLink(link.userId, { consentAt: link.consentAt ? null : new Date() })
    if (what === 'receipts') await updateLink(link.userId, { receipts: !link.receipts })
    if (what === 'alerts') await updateLink(link.userId, { alerts: !link.alerts })
    if (what === 'daily') await updateLink(link.userId, { dailySummary: !link.dailySummary })
    if (what === 'hour') {
      const at = SUMMARY_HOURS.indexOf(link.summaryHour)
      await updateLink(link.userId, { summaryHour: SUMMARY_HOURS[(at + 1) % SUMMARY_HOURS.length] ?? 20 })
    }
    if (what === 'pause') {
      const live = liveFor(link.userId)
      await live.mute((await live.pausedUntil()) === null)
    }
    await ctx.answerCallbackQuery({ text: 'Saved' })
    const panel = await settingsPanel(link.userId)
    if (panel) await words(ctx, panel.caption, panel.keyboard)
  })

  // Add money: an app's ways in, then a read-back before anything is sent.
  b.callbackQuery(/^pm:(.+)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    await ctx.answerCallbackQuery()
    const panel = await moneyFor(link.userId, ctx.match[1] ?? '')
    if (panel) await (onPicture(ctx) ? words(ctx, panel.caption, panel.keyboard) : show(ctx, panel))
  })

  // Mute or unmute a channel's calls from under one of them: still read and scored, shown nowhere.
  b.callbackQuery(/^c(m|u):(.+)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const [, which, sourceId = ''] = ctx.match
    const mute = which === 'm'
    const source = await getSource(sourceId)
    const ok = await setCallerMuted(link.userId, sourceId, mute)
    if (!ok) {
      await ctx.answerCallbackQuery({ text: 'You don’t get calls from that channel any more.' })
      return
    }
    callEvents.emit('changed', { userId: link.userId })
    const name = source?.title ?? 'That caller'
    await ctx.answerCallbackQuery({ text: mute ? `Muted ${name}` : `${name} is back on` })
    await ctx.reply(
      mute
        ? `🔕 <b>${html(name)}</b> is muted. Its calls are still read and scored, and show nowhere until you unmute it.`
        : `🔔 <b>${html(name)}</b> is back on. Its next call comes to your glasses and here.`,
      {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text(
          mute ? 'Unmute' : 'Mute again',
          `c${mute ? 'u' : 'm'}:${sourceId}`,
        ),
      },
    )
  })

  // An asked trade's read-back: Confirm sends it once, through the same path as the lens.
  b.callbackQuery(/^ak(!|x):(.+)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const [, go, ticketId = ''] = ctx.match
    if (go === '!') await ctx.answerCallbackQuery({ text: 'Sending…' }).catch(() => {})
    const { toast } = await confirmInChat({
      userId: link.userId,
      ticketId,
      go: go === '!',
      edit: (text, keyboard) =>
        ctx
          .editMessageText(text, { parse_mode: 'HTML', ...(keyboard ? { reply_markup: keyboard } : {}) })
          .catch(notModified),
    })
    if (go !== '!') await ctx.answerCallbackQuery({ text: toast }).catch(() => {})
  })
  b.callbackQuery(/^p(t|f)(?<go>!?):(.+)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const [, kind, go, connectionId = ''] = ctx.match
    const live = liveFor(link.userId)
    const view = live.fundView(connectionId)
    const route = view?.routes.find((r) => r.kind === (kind === 't' ? 'top-up' : 'move-funding'))
    if (!view || !route) {
      await ctx.answerCallbackQuery({ text: 'That isn’t available now.' })
      return
    }
    const action: FundAction =
      route.kind === 'move-funding'
        ? { connectionId, kind: 'funding', coin: route.coin, amountUsd: route.amountUsd }
        : { connectionId, kind: 'topup' }
    if (!go) {
      await ctx.answerCallbackQuery()
      await words(
        ctx,
        [`<b>${html(route.title)}?</b>`, `${html(view.app)} · ${view.world}`, html(route.detail ?? '')]
          .filter(Boolean)
          .join('\n'),
        new InlineKeyboard()
          .text(kind === 't' ? '✅ Add it' : '✅ Move it', `p${kind}!:${connectionId}`)
          .text('← Back', `pm:${connectionId}`),
      )
      return
    }
    await ctx.answerCallbackQuery({ text: 'Sending…' })
    const { result } = await live.fund(action, { via: 'telegram' })
    await words(
      ctx,
      result.ok
        ? `✅ <b>${html(result.headline)}</b>${result.detail ? `\n${html(result.detail)}` : ''}`
        : `❌ <b>Not done:</b> ${html(result.headline)}${result.detail ? `\n${html(result.detail)}` : ''}\nNothing was sent.`,
      new InlineKeyboard().text('← Add money', 'p:money').text('← Home', 'p:home'),
    )
  })

  b.command('privacy', async (ctx) => {
    if (!ctx.from) return
    const link = await linkForTelegramUser(String(ctx.from.id))
    await ctx.reply(CONSENT_TEXT, { parse_mode: 'HTML', reply_markup: link ? consentKeyboard() : undefined })
  })

  b.callbackQuery(/^consent:(yes|no)$/, async (ctx) => {
    const link = await linkForTelegramUser(String(ctx.from.id))
    if (!link) {
      await ctx.answerCallbackQuery({ text: 'Link Telegram on the Sōba website first.' })
      return
    }
    const yes = ctx.match[1] === 'yes'
    await updateLink(link.userId, { consentAt: yes ? new Date() : null })
    await ctx.answerCallbackQuery({ text: yes ? 'Allowed' : 'Not allowed' })
    await ctx.editMessageText(
      yes
        ? '<b>Allowed.</b> Forward me a call any time. You can change this with /privacy.'
        : '<b>Not allowed.</b> I won’t read calls until you say so: send /privacy.',
      { parse_mode: 'HTML' },
    )
  })

  b.callbackQuery(/^ignore:(.+)$/, async (ctx) => {
    const link = await linkForTelegramUser(String(ctx.from.id))
    const call = await getCall(ctx.match[1] ?? '')
    if (!link || !call || call.userId !== link.userId) {
      await ctx.answerCallbackQuery({ text: 'That call isn’t yours.' })
      return
    }
    const settled = await settleCall(call.id, 'ignored')
    if (settled) {
      await refreshStatus(settled)
      callEvents.emit('changed', { userId: settled.userId })
    }
    await ctx.answerCallbackQuery({ text: settled ? 'Ignored' : 'It already moved on' })
  })

  // Copying a call here: pick the app, read it back word for word as the lens does,
  // then the same copy path as the glasses. Everything is re-checked when you confirm.
  const ownCall = async (ctx: CallbackQueryContext<Context>, callId: string) => {
    const link = await owner(ctx)
    if (!link) return null
    const call = await getCall(callId)
    if (!call || call.userId !== link.userId) {
      await ctx.answerCallbackQuery({ text: 'That call isn’t yours.' })
      return null
    }
    return { link, call }
  }
  b.callbackQuery(/^cc:(.+)$/, async (ctx) => {
    const own = await ownCall(ctx, ctx.match[1] ?? '')
    if (!own) return
    const found = await liveFor(own.link.userId).callOffers(own.call.id)
    if (!found || found.offers.length === 0) {
      await ctx.answerCallbackQuery({
        text: found?.reason ? `Can’t copy it: ${found.reason}` : 'That call moved on.',
        show_alert: true,
      })
      return
    }
    await ctx.answerCallbackQuery()
    const keyboard = new InlineKeyboard()
    for (const offer of found.offers.slice(0, 3))
      keyboard.text(offer.label, `cv:${own.call.id}:${offer.venue}`).row()
    await ctx
      .editMessageReplyMarkup({ reply_markup: keyboard.text('← Back', `cb:${own.call.id}`) })
      .catch(notModified)
  })
  // The read-back's Copy button carries its world (r Real, d Demo): if the account switched
  // worlds since, the offer now points at the other money, so it's read again instead of sent.
  b.callbackQuery(/^c(v|y):([^:]+):([a-z]+)(?::([rd]))?$/, async (ctx) => {
    const [, step, callId = '', venue, world] = ctx.match
    const own = await ownCall(ctx, callId)
    if (!own) return
    const live = liveFor(own.link.userId)
    const offer = (await live.callOffers(callId))?.offers.find((o) => o.venue === venue)
    if (!offer) {
      await ctx.answerCallbackQuery({ text: 'That copy isn’t available any more.', show_alert: true })
      await refreshStatus(own.call)
      return
    }
    if (step === 'y' && world !== (offer.mode === 'live' ? 'r' : 'd')) {
      await ctx.answerCallbackQuery({
        text: `You’re in ${offer.mode === 'live' ? 'Real' : 'Demo'} now. Read it again before copying. Nothing was sent.`,
        show_alert: true,
      })
      await refreshStatus(own.call)
      return
    }
    if (step === 'v') {
      await ctx.answerCallbackQuery()
      await ctx
        .editMessageText(
          [
            `<b>Copy this call in ${offer.mode === 'live' ? 'Real' : 'Demo'}?</b>`,
            ...offer.confirm.map(html),
            '',
            '<i>The price is checked again when you confirm.</i>',
          ].join('\n'),
          {
            parse_mode: 'HTML',
            reply_markup: new InlineKeyboard()
              .text('✅ Copy it', `cy:${callId}:${venue}:${offer.mode === 'live' ? 'r' : 'd'}`)
              .text('← Back', `cb:${callId}`),
          },
        )
        .catch(notModified)
      return
    }
    // One send per call at a time: a second tap while the first is on its way does nothing.
    if (copying.has(callId)) {
      await ctx.answerCallbackQuery({ text: 'Already sending it…' }).catch(() => {})
      return
    }
    copying.add(callId)
    await ctx.answerCallbackQuery({ text: `Sending to ${offer.label.replace(/^Copy \$[\d.]+ on /, '')}…` })
    const { result } = await live
      .copyFromTelegram(callId, offer.connectionId)
      .finally(() => copying.delete(callId))
    const now = await getCall(callId)
    if (result.ok && now) await refreshStatus(now)
    else
      await ctx
        .editMessageText(
          `❌ <b>Not copied:</b> ${html(result.headline)}${result.detail ? `\n${html(result.detail)}` : ''}\nNothing was sent.`,
          {
            parse_mode: 'HTML',
            reply_markup: new InlineKeyboard().text('← Back to the call', `cb:${callId}`),
          },
        )
        .catch(notModified)
  })
  b.callbackQuery(/^cb:(.+)$/, async (ctx) => {
    const own = await ownCall(ctx, ctx.match[1] ?? '')
    if (!own) return
    await ctx.answerCallbackQuery()
    await refreshStatus(own.call)
  })

  // A deposit address: an exchange asks which network first; then the card (QR, network,
  // warning) as its own message to keep, and the arrival is watched for 30 minutes.
  b.callbackQuery(/^pd:(.+)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const connectionId = ctx.match[1] ?? ''
    await ctx.answerCallbackQuery()
    const keyboard = new InlineKeyboard()
    Object.entries(DEPOSIT_NETWORKS).forEach(([net, name], i) => {
      if (i > 0 && i % 2 === 0) keyboard.row()
      keyboard.text(`USDT · ${name}`, `pa:${connectionId}:${net}`)
    })
    await words(
      ctx,
      '📥 <b>Which network will you send from?</b>\nThe address is for USDT on that network only.',
      keyboard.row().text('← Back', `pm:${connectionId}`),
    )
  })
  b.callbackQuery(/^pa:(.+):([A-Z0-9]+)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const [, connectionId = '', net = ''] = ctx.match
    await ctx.answerCallbackQuery({ text: 'Getting the address…' })
    const found = await depositFor(link.userId, connectionId, net)
    if ('error' in found) {
      await ctx.answerCallbackQuery({ text: found.error, show_alert: true }).catch(() => {})
      await ctx.reply(`❌ ${html(found.error)}`, { parse_mode: 'HTML' })
      return
    }
    const { data } = found
    await sendPicture(
      link.chatId,
      depositCard(data, found.mode),
      depositCaption(data),
      new InlineKeyboard().copyText('📋 Copy address', data.address),
    )
    liveFor(link.userId).watchArrival(connectionId)
  })

  // Pause alerts from an alert message (the same pause as the lens and the website), or resume.
  b.callbackQuery(/^mute:(on|off)$/, async (ctx) => {
    const link = await owner(ctx)
    if (!link) return
    const until = await liveFor(link.userId).mute(ctx.match[1] === 'on')
    const clock = (ms: number) =>
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: link.timeZone ?? 'UTC',
      }).format(ms)
    await ctx.answerCallbackQuery({ text: until ? `Paused till ${clock(until)}` : 'Alerts are back on' })
    await ctx
      .editMessageReplyMarkup({
        reply_markup: new InlineKeyboard()
          .text(
            until ? `🔔 Resume (paused till ${clock(until)})` : '🔕 Pause 15 min',
            until ? 'mute:off' : 'mute:on',
          )
          .url('Open Sōba ↗', `${WEBSITE()}/app`),
      })
      .catch(notModified)
  })

  // A shortcut's proposal while the glasses are off. Do it runs the same proposal the lens would,
  // re-planned and checked at confirm (cap, pause, the position read again); Skip drops it. Only
  // the linked user's own engine holds their proposals, so another account's button finds nothing.
  b.callbackQuery(SHORTCUT_CALLBACK, async (ctx) => {
    const link = await linkForTelegramUser(String(ctx.from.id))
    if (!link) {
      await ctx.answerCallbackQuery({ text: 'Link Telegram on the Sōba website first.' })
      return
    }
    const verb = ctx.match[1]
    const id = ctx.match[2] ?? ''
    const live = liveFor(link.userId)
    // Callbacks belong to the linked owner's private chat, including stale buttons after a restart.
    if (ctx.chat?.type !== 'private' || String(ctx.chat.id) !== link.chatId) {
      await ctx.answerCallbackQuery({ text: 'Open the original request in your Sōba bot chat.' })
      return
    }
    const removeButtons = () =>
      ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } }).catch(() => {})
    if (verb === 'skip') {
      const skipped = await live.skipShortcut(id, 'telegram')
      if (!skipped) await removeButtons()
      await ctx.answerCallbackQuery({ text: skipped ? 'Skipped: nothing was sent' : 'It already ended' })
      return
    }
    // Answer at once (Telegram waits ~15 s); the message itself is edited with how it ended.
    await ctx.answerCallbackQuery({ text: 'Checking your request…' })
    const { result } = await live.confirmShortcut(id, 'telegram')
    if (!result.ok && result.headline === 'Request expired') {
      await removeButtons()
      await ctx.reply(
        'That request expired or was already handled. This tap sent nothing. Check the original message or Activity for its outcome.',
      )
    }
  })

  // Private chat: forwarded calls, pasted text, screenshots.
  b.on('message', async (ctx) => {
    const msg = ctx.message
    if (ctx.chat.type !== 'private' || !ctx.from) return
    if (msg.text?.startsWith('/')) {
      const link = await linkForTelegramUser(String(ctx.from.id))
      await help(String(ctx.chat.id), link?.userId ?? null)
      return
    }
    const link = await linkForTelegramUser(String(ctx.from.id))
    if (!link) {
      await ctx.reply('Sign in to link this chat to Sōba, or try Sōba first.', {
        parse_mode: 'HTML',
        reply_markup: connectKeyboard(),
      })
      return
    }
    // A demo account's messages are read by the same paid reader: they share the demo's hourly budget.
    if ((await isAnonymousUser(link.userId)) && !guestTurn()) {
      await ctx.reply('The demo is busy right now. Try again in a few minutes, or sign up to keep going.', {
        reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
      })
      return
    }
    // Ask: a voice note, or typed words that aren't a call, get the lens's answers.
    const ask = (text: string, heard?: boolean) =>
      answerInChat({
        chatId: String(ctx.chat.id),
        userId: link.userId,
        firstName: ctx.from.first_name,
        text,
        replyTo: msg.message_id,
        heard,
      })
    if (msg.voice) {
      await ctx.replyWithChatAction('typing').catch(() => {})
      const heard = await hearVoiceNote({
        fileId: msg.voice.file_id,
        seconds: msg.voice.duration,
        bytes: msg.voice.file_size,
        keyterms: liveFor(link.userId).askKeyterms(ctx.from.first_name),
      })
      if (!heard.ok) {
        await ctx.reply(`🤷 ${html(heard.reason)}. Try again, or type it.`, {
          reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
        })
        return
      }
      await ask(heard.text, true)
      return
    }
    if (msg.text && !originOf(msg).forwarded && !looksLikeCall(msg.text)) {
      await ask(msg.text)
      return
    }
    if (!link.consentAt) {
      await ctx.reply(`${CONSENT_TEXT}\n\nThen send the call again.`, {
        parse_mode: 'HTML',
        reply_markup: consentKeyboard(),
      })
      return
    }
    if (!parsingAvailable()) {
      await ctx.reply('Call reading isn’t set up on this server yet.')
      return
    }
    const text = msg.text ?? msg.caption ?? ''
    if (!text && !msg.photo) {
      await ctx.reply('Send me a call as text, a forward, or a picture.')
      return
    }
    // 👀 while it's read (instead of a "typing…" message), then 👌 or 🤷: no extra messages.
    await ctx.react('👀').catch(() => {})
    const origin = originOf(msg)
    const result = await receiveCall({
      recipients: [{ userId: link.userId, chatId: String(ctx.chat.id), replyTo: msg.message_id }],
      via: origin.forwarded ? 'forward' : 'direct',
      source: origin.source,
      sourceTitle: origin.forwarded ? origin.title : 'you',
      postedAt: origin.postedAt,
      text,
      image: await photoOf(b, msg),
    })
    await ctx.react(result.ok ? '👌' : '🤷').catch(() => {})
    if (!result.ok) {
      await ctx.reply(`I couldn’t use that one: ${html(result.reason)}.`, {
        parse_mode: 'HTML',
        reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
      })
    }
  })

  // Guest mode: someone tagged the bot under a call in a group it isn't in.
  b.on('guest_message', async (ctx) => {
    const gm = ctx.update.guest_message
    const caller = gm?.from
    if (!gm || !caller) return
    const answer = (text: string, keyboard?: InlineKeyboard) =>
      ctx.answerGuestQuery({
        type: 'article',
        id: randomUUID(),
        title: 'Sōba',
        reply_markup: keyboard,
        input_message_content: { message_text: text, parse_mode: 'HTML' },
      })
    const link = await linkForTelegramUser(String(caller.id))
    if (!link) {
      await answer('Connect Telegram to Sōba first, then tag me under a call again.', connectKeyboard())
      return
    }
    if (!link.consentAt) {
      const sent = await send(link.chatId, CONSENT_TEXT, consentKeyboard())
      await answer(
        sent
          ? 'I sent you a private message first. Allow call reading there, then tag me again.'
          : 'I couldn’t send the private message. Open the bot chat, allow call reading, then tag me again.',
      )
      return
    }
    if (!parsingAvailable()) {
      await answer('Call reading isn’t set up on this server yet.')
      return
    }
    // The call is the message they replied to (or their own message, minus the tag).
    const target = gm.reply_to_message ?? gm
    const mention = new RegExp(`@${b.botInfo?.username ?? 'soba'}\\b`, 'gi')
    const text = (target.text ?? target.caption ?? '').replace(target === gm ? mention : /$^/, '').trim()
    const origin = originOf(target)
    const author =
      !origin.forwarded && target.from && !target.sender_chat
        ? {
            id: `user:${target.from.id}`,
            kind: 'user' as const,
            title: fullName(target.from),
            username: target.from.username ?? null,
          }
        : origin.source
    const group = 'title' in gm.chat && gm.chat.title ? gm.chat.title : null
    const title = author
      ? `${author.title}${group && author.title !== group ? ` in ${group}` : ''}`
      : (group ?? 'a group')
    const result = await receiveCall({
      recipients: [{ userId: link.userId, chatId: link.chatId }],
      via: 'guest',
      source: author,
      sourceTitle: title,
      postedAt: origin.postedAt,
      text,
      image: await photoOf(b, target),
    })
    // Said in the group, so it stays short: details are in the private chat.
    await answer(
      result.ok
        ? `📥 Sent to ${html(caller.first_name)}’s glasses: <b>${html(result.title)}</b>`
        : `Couldn’t read that one: ${html(result.reason)}.`,
    )
  })

  // A channel that made the bot an admin: each post may be a call for its followers.
  b.on('channel_post', async (ctx) => {
    const post = ctx.channelPost
    const chatId = String(post.chat.id)
    const source = await getSource(chatId)
    if (!source?.botAdmin || !parsingAvailable()) return
    const recipients = []
    for (const { userId, muted } of await followers(chatId)) {
      const link = await linkForUser(userId)
      if (link?.consentAt) recipients.push({ userId, chatId: link.chatId, muted })
    }
    if (recipients.length === 0) return
    const text = post.text ?? post.caption ?? ''
    if (!text && !post.photo) return
    await receiveCall({
      recipients,
      via: 'channel',
      source: {
        id: chatId,
        kind: 'channel',
        title: post.chat.title ?? 'a channel',
        username: post.chat.username ?? null,
      },
      sourceTitle: post.chat.title ?? 'a channel',
      postedAt: new Date(post.date * 1000),
      text,
      image: await photoOf(b, post),
    })
  })

  // Added to (or removed from) a channel as an admin.
  b.on('my_chat_member', async (ctx) => {
    const update = ctx.myChatMember
    const chat = update.chat
    if (chat.type !== 'channel') return
    const id = String(chat.id)
    const title = chat.title ?? 'your channel'
    const admin = update.new_chat_member.status === 'administrator'
    const link = await linkForTelegramUser(String(update.from.id))
    await upsertSource(
      { id, kind: 'channel', title, username: chat.username ?? null },
      { botAdmin: admin, ...(admin ? { addedBy: link?.userId ?? null } : {}) },
    )
    if (!link) return
    if (admin) {
      await follow(link.userId, id)
      await send(link.chatId, `I’m reading <b>${html(title)}</b> now. Calls posted there go to your glasses.`)
    } else {
      await send(link.chatId, `I can’t read <b>${html(title)}</b> any more.`)
    }
  })

  b.catch((error) => console.warn(`[telegram] update failed: ${String(error.error).slice(0, 160)}`))
  return b
}

/**
 * Development: long polling (no public address needed). Production: set
 * TELEGRAM_WEBHOOK_SECRET; updates then arrive at /api/telegram-webhook.
 */
export async function startTelegramBot(): Promise<void> {
  const b = getBot()
  if (!b) return
  if (env.NODE_ENV === 'production' && !env.TELEGRAM_WEBHOOK_SECRET) return
  // grammY removes an existing webhook on start(). A local dev server using
  // the same bot must leave the public deployment in charge of delivery.
  if (!env.TELEGRAM_WEBHOOK_SECRET && (await b.api.getWebhookInfo()).url) {
    console.info('[telegram] webhook is active; local polling is off')
    return
  }
  await b.init()
  if (env.TELEGRAM_WEBHOOK_SECRET) {
    await b.api.setWebhook(new URL(TELEGRAM_WEBHOOK_PATH, env.API_ORIGIN).href, {
      secret_token: env.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: [...ALLOWED_UPDATES],
    })
  }
  if (b.botInfo.username) setBotUsername(b.botInfo.username)
  void syncBotProfile(b.api, b.botInfo)
    .then((changed) => {
      if (changed.length) console.log(`[telegram] @${b.botInfo.username} updated: ${changed.join(', ')}`)
    })
    .catch((error) =>
      console.warn(`[telegram] couldn’t update the bot’s settings: ${String(error).slice(0, 160)}`),
    )
  if (env.TELEGRAM_WEBHOOK_SECRET) return
  await b.start({
    allowed_updates: ALLOWED_UPDATES,
    onStart: (info) => console.log(`[telegram] @${info.username} is listening (long polling)`),
  })
}

export async function stopTelegramBot(): Promise<void> {
  if (bot?.isRunning()) await bot.stop()
}
