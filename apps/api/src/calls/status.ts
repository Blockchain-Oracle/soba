import { type Condition, fixHref } from '@soba/core'
import { InlineKeyboard } from 'grammy'
import { env } from '../env'
import { hub } from '../gateway/hub'
import { edit, refFromRow } from '../telegram/api'
import { callConditions } from './availability'
import type { CallRow } from './repo'
import { statusMessage } from './text'

/** The buttons under a waiting call: copy it here (R6-10) or ignore it, and each fix that's needed. */
export function ignoreKeyboard(
  callId: string,
  conditions: Condition[] = [],
  /** A channel that sends calls by itself: offer to mute it. */
  muteSource?: string | null,
): InlineKeyboard {
  const keyboard = new InlineKeyboard().text('📋 Copy…', `cc:${callId}`).text('Ignore', `ignore:${callId}`)
  if (muteSource) keyboard.text('🔕 Mute caller', `cm:${muteSource}`)
  for (const c of conditions) {
    const href = fixHref(c)
    if (href && c.fixCopy && c.fix !== 'lens:copy')
      keyboard.row().url(`${c.fixCopy} · ${c.app}`, new URL(href, env.WEB_ORIGIN).href)
  }
  return keyboard
}

export function glassesOn(userId: string): boolean {
  return hub.glassesCount(userId) > 0
}

/** Bring a call's Telegram message up to date (status, outcome). */
export async function refreshStatus(row: CallRow): Promise<void> {
  const ref = refFromRow(row)
  if (!ref) return
  const conditions = await callConditions(row.userId)
  await edit(
    ref,
    statusMessage(row, glassesOn(row.userId), conditions),
    row.status === 'armed'
      ? ignoreKeyboard(row.id, conditions, row.via === 'channel' ? row.sourceId : null)
      : undefined,
  )
}
