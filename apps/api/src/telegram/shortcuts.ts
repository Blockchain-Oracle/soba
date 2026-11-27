import { InlineKeyboard } from 'grammy'
import { edit, html, type MessageRef, send } from './api'
import { linkForUser } from './repo'

/**
 * A shortcut's proposal in Telegram, for when the glasses are off (Abu,
 * 2026-11-25: Telegram may confirm). [Do it] runs the same ticket the lens
 * would, with the same checks at confirm (the position read again, the cap,
 * the pause); [Skip] drops it. It expires like on the lens, and the message
 * is edited to say how it ended, wherever it was answered.
 */

export const SHORTCUT_CALLBACK = /^sc:(do|skip):([0-9a-f-]{36})$/

export async function telegramProposal(
  userId: string,
  proposal: { id: string; title: string; lines: string[]; label: string; expiresAt: number },
): Promise<MessageRef | null> {
  const link = await linkForUser(userId).catch(() => null)
  if (!link?.alerts) return null
  const text = [
    `⚡ <b>${html(proposal.title)}</b>`,
    ...proposal.lines.map(html),
    '',
    `<b>${html(proposal.label)}</b>`,
    `<i>Answer by ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: link.timeZone ?? 'UTC' }).format(proposal.expiresAt)}. It's checked again when you answer.</i>`,
  ].join('\n')
  const keyboard = new InlineKeyboard()
    .text('✅ Do it', `sc:do:${proposal.id}`)
    .text('Skip', `sc:skip:${proposal.id}`)
  return send(link.chatId, text, keyboard)
}

/** How it ended, in place of the buttons: "✓ Done · Closed 50% of ETH", "Expired", "Skipped". */
export async function settleTelegramProposal(
  ref: MessageRef,
  proposal: { title: string; label: string },
  outcome: string,
): Promise<void> {
  await edit(
    ref,
    [`⚡ <b>${html(proposal.title)}</b>`, html(proposal.label), '', `<b>${html(outcome)}</b>`].join('\n'),
  )
}
