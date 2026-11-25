import { InlineKeyboard } from 'grammy'
import { hub } from '../gateway/hub'
import { edit, refFromRow } from '../telegram/api'
import type { CallRow } from './repo'
import { statusMessage } from './text'

/** Telegram's own button under a waiting call: ignore it (copying happens only on the glasses). */
export function ignoreKeyboard(callId: string): InlineKeyboard {
  return new InlineKeyboard().text('Ignore', `ignore:${callId}`)
}

export function glassesOn(userId: string): boolean {
  return hub.glassesCount(userId) > 0
}

/** Bring a call's Telegram message up to date (status, outcome). */
export async function refreshStatus(row: CallRow): Promise<void> {
  const ref = refFromRow(row)
  if (!ref) return
  await edit(
    ref,
    statusMessage(row, glassesOn(row.userId)),
    row.status === 'armed' ? ignoreKeyboard(row.id) : undefined,
  )
}
