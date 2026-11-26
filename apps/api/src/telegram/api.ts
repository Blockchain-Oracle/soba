import { GrammyError, InlineKeyboard } from 'grammy'
import { telegramClient } from './client'

/**
 * Sending and editing the bot's messages, for any part of the server (calls,
 * receipts, summaries) without depending on the update handlers.
 */

let username: string | null = null

export function botUsername(): string | null {
  return username
}

export function setBotUsername(name: string): void {
  username = name
}

/** HTML parse mode: everything that isn't markup must be escaped. */
export function html(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Where a status message lives: a chat message, or a guest reply (an inline message). */
export type MessageRef = { chatId: string; messageId: number } | { inlineMessageId: string }

export function refFromRow(row: {
  botChatId: string | null
  botMessageId: number | null
}): MessageRef | null {
  if (row.botChatId?.startsWith('inline:')) return { inlineMessageId: row.botChatId.slice('inline:'.length) }
  if (row.botChatId && row.botMessageId !== null)
    return { chatId: row.botChatId, messageId: row.botMessageId }
  return null
}

export function refToRow(ref: MessageRef): { botChatId: string; botMessageId: number | null } {
  return 'inlineMessageId' in ref
    ? { botChatId: `inline:${ref.inlineMessageId}`, botMessageId: null }
    : { botChatId: ref.chatId, botMessageId: ref.messageId }
}

/** Send to a chat. Returns the message, or null if Telegram refused (the person blocked the bot). */
export async function send(
  chatId: string,
  text: string,
  keyboard?: InlineKeyboard,
  /** Show it as a reply to this message (the forwarded call). */
  replyTo?: number,
): Promise<{ chatId: string; messageId: number } | null> {
  const result = await sendObserved(chatId, text, keyboard, replyTo)
  return result.state === 'sent' ? result.message : null
}

export type NoticeDelivery = 'sent' | 'not-sent' | 'unconfirmed'

/** A transport failure cannot prove whether Telegram accepted the message before the connection broke. */
export async function sendObserved(
  chatId: string,
  text: string,
  keyboard?: InlineKeyboard,
  replyTo?: number,
): Promise<
  { state: 'sent'; message: { chatId: string; messageId: number } } | { state: 'not-sent' | 'unconfirmed' }
> {
  const bot = telegramClient()?.api
  if (!bot) return { state: 'not-sent' }
  try {
    const message = await bot.sendMessage(chatId, text, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: keyboard,
      reply_parameters: replyTo ? { message_id: replyTo, allow_sending_without_reply: true } : undefined,
    })
    return { state: 'sent', message: { chatId, messageId: message.message_id } }
  } catch (error) {
    console.warn(`[telegram] send to ${chatId} failed: ${describe(error)}`)
    return { state: error instanceof GrammyError && error.error_code < 500 ? 'not-sent' : 'unconfirmed' }
  }
}

/** Edit a status message in place. Unchanged text is not an error. */
export async function edit(ref: MessageRef, text: string, keyboard?: InlineKeyboard): Promise<void> {
  const bot = telegramClient()?.api
  if (!bot) return
  const other = {
    parse_mode: 'HTML' as const,
    link_preview_options: { is_disabled: true },
    reply_markup: keyboard ?? new InlineKeyboard([]),
  }
  try {
    if ('inlineMessageId' in ref) await bot.editMessageTextInline(ref.inlineMessageId, text, other)
    else await bot.editMessageText(ref.chatId, ref.messageId, text, other)
  } catch (error) {
    if (error instanceof GrammyError && /not modified/i.test(error.description)) return
    console.warn(`[telegram] edit failed: ${describe(error)}`)
  }
}

function describe(error: unknown): string {
  return error instanceof GrammyError
    ? `${error.error_code} ${error.description}`
    : String(error).slice(0, 120)
}
