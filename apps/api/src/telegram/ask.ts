import type { TradeReceipt } from '@soba/core'
import { InlineKeyboard } from 'grammy'
import { explorerLinkFor } from '../connections/explorer'
import { env } from '../env'
import { type AskReply, liveFor } from '../live/user-live'
import { rateLimiter } from '../net/client-ip'
import { CLIP, speechAvailable, transcribeClip } from '../voice/stt'
import { html } from './api'
import { telegramClient } from './client'
import { sendPanel } from './panels'

/**
 * Ask Sōba in the chat: a typed question or a voice note gets the
 * same reader, the same checks and the same words as the glasses and the
 * website (`UserLive.ask`). An answer comes back as text, "how am I doing"
 * as the Today picture, and a trade as its read-back with a Confirm button.
 */

const WEBSITE = () => env.WEB_ORIGIN.replace(/\/$/, '')
/** The same pace as the website's Ask. */
const asking = rateLimiter(12, 60_000)
/** Telegram voice notes longer than this aren't one command. */
const MAX_VOICE_SECONDS = 20

/** Words that make typed text a trading call to read rather than a question. */
const CALL_WORDS = /\b(entry|entries|sl|stop[\s-]?loss|tp\d?|targets?|take[\s-]?profit|leverage|cross)\b/gi

/**
 * A pasted or typed call ("BTC long, entry 64k, SL 62k, TP 68k") rather than
 * a question or a command ("how am I doing", "close half my ETH"): call
 * words, or numbers with one, or the many lines calls are written in.
 */
export function looksLikeCall(text: string): boolean {
  const lines = text.split('\n').filter((l) => l.trim()).length
  if (lines >= 3) return true
  const words = new Set((text.match(CALL_WORDS) ?? []).map((w) => w.toLowerCase().replace(/\d|[\s-]/g, '')))
  const numbers = (text.match(/\d+(?:[.,]\d+)?k?/gi) ?? []).length
  return words.size >= 2 || (words.size === 1 && numbers >= 2)
}

const reply = (replyTo: number) => ({
  parse_mode: 'HTML' as const,
  reply_parameters: { message_id: replyTo, allow_sending_without_reply: true },
})

/** Answer one question in the chat it was asked in. `heard`: it was a voice note, said back first. */
export async function answerInChat(input: {
  chatId: string
  userId: string
  firstName: string
  text: string
  replyTo: number
  heard?: boolean
}): Promise<void> {
  const api = telegramClient()?.api
  if (!api) return
  const { chatId, userId, replyTo } = input
  if (!asking(userId)) {
    await api.sendMessage(chatId, 'That’s a lot in a minute. Ask again shortly.', reply(replyTo))
    return
  }
  await api.sendChatAction(chatId, 'typing').catch(() => {})
  const answer = await liveFor(userId).ask(input.text, input.firstName)
  const said = input.heard ? `🎙 <i>“${html(input.text)}”</i>\n\n` : ''
  await sendReply(chatId, userId, answer, said, replyTo)
}

async function sendReply(
  chatId: string,
  userId: string,
  answer: AskReply,
  said: string,
  replyTo: number,
): Promise<void> {
  const api = telegramClient()?.api
  if (!api) return
  const [first = '', ...rest] = answer.kind === 'ticket' ? [] : answer.lines
  const lines = `<b>${html(first)}</b>${rest.length ? `\n${rest.map(html).join('\n')}` : ''}`
  if (answer.kind === 'refuse') {
    await api.sendMessage(chatId, `${said}🤷 ${lines}`, reply(replyTo))
    return
  }
  if (answer.kind === 'answer') {
    // "How am I doing": the Today picture, with the answer's own words on top.
    if (
      answer.topic === 'today' &&
      (await sendPanel(chatId, userId, 'today', { lead: said + lines, replyTo }))
    )
      return
    const keyboard = new InlineKeyboard()
    if (answer.topic === 'money' && answer.connectionId)
      keyboard.text('💰 Add money', `pm:${answer.connectionId}`)
    if (answer.topic === 'pause') keyboard.text('⚙️ Settings', 'p:settings')
    if (answer.topic === 'help') keyboard.url('Open Sōba ↗', `${WEBSITE()}/app`)
    await api.sendMessage(chatId, `${said}${lines}`, {
      ...reply(replyTo),
      ...(keyboard.inline_keyboard.flat().length ? { reply_markup: keyboard } : {}),
    })
    return
  }
  const t = answer.ticket
  const world = t.mode === 'test' ? ' · Demo' : ''
  const [head = '', ...more] = t.readBack
  await api.sendMessage(
    chatId,
    `${said}<b>${html(t.title)}</b>${world}\n<b>${html(head)}</b>\n${more.map(html).join('\n')}`,
    {
      ...reply(replyTo),
      reply_markup: new InlineKeyboard().text(`✅ ${t.label}`, `ak!:${t.id}`).text('Cancel', `akx:${t.id}`),
    },
  )
}

/** The read-back's Confirm, or Cancel: the message is edited with how it ended. */
export async function confirmInChat(input: {
  userId: string
  ticketId: string
  go: boolean
  edit: (text: string, keyboard?: InlineKeyboard) => Promise<unknown>
}): Promise<{ toast: string }> {
  if (!input.go) {
    await input.edit('Cancelled. Nothing was sent.')
    return { toast: 'Cancelled' }
  }
  const receipt: TradeReceipt = await liveFor(input.userId).confirmTrade(
    input.ticketId,
    undefined,
    'telegram',
  )
  const mark = receipt.ok ? '✅' : receipt.state === 'unknown' ? '⏳' : '❌'
  // On-chain, the receipt links its proof, as Activity does (exchanges have no explorer).
  const proof = receipt.record ? await explorerLinkFor(input.userId, receipt.record).catch(() => null) : null
  await input.edit(
    `${mark} <b>${html(receipt.headline)}</b>${receipt.detail ? `\n${html(receipt.detail)}` : ''}\n<i>${html(receipt.title)}</i>`,
    proof ? new InlineKeyboard().url('On the explorer', proof) : undefined,
  )
  return { toast: receipt.ok ? 'Done' : receipt.headline }
}

/** A voice note's words, heard by the same speech reader as the website's mic, or why not. */
export async function hearVoiceNote(input: {
  fileId: string
  seconds: number
  bytes: number | undefined
  keyterms: string[]
}): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  if (!speechAvailable()) return { ok: false, reason: 'Voice isn’t set up on this server' }
  if (input.seconds > MAX_VOICE_SECONDS || (input.bytes ?? 0) > CLIP.maxBytes)
    return { ok: false, reason: `Keep it under ${MAX_VOICE_SECONDS} seconds` }
  const api = telegramClient()?.api
  if (!api) return { ok: false, reason: 'Telegram isn’t set up on this server' }
  try {
    const file = await api.getFile(input.fileId)
    if (!file.file_path) return { ok: false, reason: 'Couldn’t get that voice note' }
    const response = await fetch(
      `https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${file.file_path}`,
      {
        signal: AbortSignal.timeout(15_000),
      },
    )
    if (!response.ok) return { ok: false, reason: 'Couldn’t get that voice note' }
    const audio = new Blob([await response.arrayBuffer()], { type: 'audio/ogg' })
    return transcribeClip(audio, input.keyterms)
  } catch {
    return { ok: false, reason: 'Couldn’t get that voice note' }
  }
}
