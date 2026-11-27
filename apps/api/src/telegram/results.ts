import { VENUES, type VenueId } from '@soba/core'
import { InlineKeyboard, InputFile } from 'grammy'
import type { CallRow } from '../calls/repo'
import { env } from '../env'
import { html } from './api'
import { telegramClient } from './client'
import { resultCard } from './render/cards'
import { png } from './render/draw'
import { linkForUser } from './repo'

/**
 * A copied call's trade closed (R6-10, `12-telegram-bot.md` §6.4 step 7): its
 * result as a picture, threaded under the call's own message so the story
 * reads top to bottom: the call, the copy, the result. Share opens the
 * website's public card for the same trade (percent and prices, no amounts).
 */
export async function sendCallResult(input: {
  userId: string
  call: CallRow
  exit: number
  leverage: number
  copiedAt: Date | null
}): Promise<void> {
  const { call, exit, leverage } = input
  const api = telegramClient()?.api
  const link = await linkForUser(input.userId).catch(() => null)
  if (!api || !link?.receipts || call.copyFillPrice === null || !call.copyVenue) return
  const entry = call.copyFillPrice
  const pct = ((exit - entry) / entry) * (call.side === 'long' ? 1 : -1) * leverage * 100
  const held = input.copiedAt ? heldFor(Date.now() - input.copiedAt.getTime()) : null
  const venue = call.copyVenue as VenueId
  const mode = call.copyMode ?? 'live'
  const share = new URLSearchParams({
    c: call.symbol,
    s: call.side,
    l: String(leverage),
    p: pct.toFixed(2),
    e: String(Number(entry.toPrecision(6))),
    m: String(Number(exit.toPrecision(6))),
    a: venue,
    w: mode,
  })
  const caption = [
    `${pct >= 0 ? '🟢' : '🔴'} <b>${html(call.symbol)} ${call.side} ${leverage}x closed: ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</b>${held ? ` in ${held}` : ''}`,
    `On ${html(VENUES[venue].name)}${mode === 'test' ? ' · Practice' : ''}. Copied from ${html(call.sourceTitle)}.`,
  ].join('\n')
  try {
    await api.sendPhoto(
      link.chatId,
      new InputFile(
        await png(
          resultCard(
            {
              symbol: call.symbol,
              side: call.side,
              leverage,
              pct,
              entry,
              exit,
              held,
              source: call.sourceTitle,
              venue,
            },
            mode,
          ),
        ),
        'soba-result.png',
      ),
      {
        caption,
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().url(
          'Share ↗',
          `${env.WEB_ORIGIN.replace(/\/$/, '')}/share/pnl?${share}`,
        ),
        ...(call.botMessageId && call.botChatId === link.chatId
          ? { reply_parameters: { message_id: call.botMessageId, allow_sending_without_reply: true } }
          : {}),
      },
    )
  } catch (error) {
    console.warn(`[telegram] result card failed: ${String(error).slice(0, 120)}`)
  }
}

/** "5 h 12 min", "3 d 4 h", "18 min". */
function heldFor(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ${minutes % 60} min`
  return `${Math.floor(hours / 24)} d ${hours % 24} h`
}
