import { type Condition, fixHref, hyperliquidExplorer } from '@soba/core'
import { eq } from 'drizzle-orm'
import { InlineKeyboard } from 'grammy'
import { db } from '../db/client'
import { connection } from '../db/schema'
import { env } from '../env'
import { hub } from '../gateway/hub'
import { edit, refFromRow } from '../telegram/api'
import { callConditions } from './availability'
import type { CallRow } from './repo'
import { statusMessage } from './text'

/** The buttons under a waiting call: copy it here or ignore it, and each fix that's needed. */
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
  const proof = row.status === 'copied' ? await copyProof(row).catch(() => null) : null
  await edit(
    ref,
    statusMessage(row, glassesOn(row.userId), conditions),
    row.status === 'armed'
      ? ignoreKeyboard(row.id, conditions, row.via === 'channel' ? row.sourceId : null)
      : proof
        ? new InlineKeyboard().url('On the explorer', proof)
        : undefined,
  )
}

/**
 * A copy on Hyperliquid, on its explorer: the transaction when Sōba kept its hash, else the
 * account's page (which lists the fill). Exchanges have no explorer, so their copies carry none.
 */
async function copyProof(row: CallRow): Promise<string | null> {
  if (row.copyVenue !== 'hyperliquid' || !row.copyMode) return null
  const base = hyperliquidExplorer(row.copyMode)
  if (row.copyRef && /^0x[0-9a-f]{64}$/i.test(row.copyRef)) return `${base}/tx/${row.copyRef}`
  if (!row.copyConnectionId) return null
  const [login] = await db
    .select({ ref: connection.accountRef })
    .from(connection)
    .where(eq(connection.id, row.copyConnectionId))
  return login && /^0x[0-9a-f]{40}$/i.test(login.ref) ? `${base}/address/${login.ref}` : null
}
