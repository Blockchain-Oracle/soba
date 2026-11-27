import { InlineKeyboard } from 'grammy'
import { env } from '../env'
import { html, type NoticeDelivery, sendObserved } from './api'
import { linkForUser } from './repo'

/**
 * Sōba's news in Telegram, for people who linked it: trade receipts (from the
 * glasses or fills from anywhere) and alerts. Each kind can be switched off on
 * the website. Best effort: a failed send never affects the trade.
 */
export async function telegramNotice(
  userId: string,
  kind: 'receipt' | 'alert',
  lines: { title: string; text: string[] },
): Promise<NoticeDelivery> {
  let link: Awaited<ReturnType<typeof linkForUser>>
  try {
    link = await linkForUser(userId)
  } catch {
    return 'unconfirmed'
  }
  if (!link) return 'not-sent'
  if (kind === 'receipt' && !link.receipts) return 'not-sent'
  if (kind === 'alert' && !link.alerts) return 'not-sent'
  const icon = kind === 'alert' ? '🔔' : '🧾'
  const web = env.WEB_ORIGIN.replace(/\/$/, '')
  // An alert can pause the rest from right here; a receipt opens its record.
  const keyboard =
    kind === 'alert'
      ? new InlineKeyboard().text('🔕 Pause 15 min', 'mute:on').url('Open Sōba ↗', `${web}/app`)
      : new InlineKeyboard().url('Activity ↗', `${web}/app/activity`)
  return (
    await sendObserved(
      link.chatId,
      [`${icon} <b>${html(lines.title)}</b>`, ...lines.text.map(html)].join('\n'),
      keyboard,
    )
  ).state
}
