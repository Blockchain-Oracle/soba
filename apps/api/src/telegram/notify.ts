import { html, send } from './api'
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
): Promise<void> {
  const link = await linkForUser(userId).catch(() => null)
  if (!link) return
  if (kind === 'receipt' && !link.receipts) return
  if (kind === 'alert' && !link.alerts) return
  const icon = kind === 'alert' ? '🔔' : '🧾'
  await send(link.chatId, [`${icon} <b>${html(lines.title)}</b>`, ...lines.text.map(html)].join('\n'))
}
