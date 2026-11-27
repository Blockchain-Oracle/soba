import type { CallVia } from '@soba/core'
import { missedReason } from '../cards/calls'
import { logActivity } from '../connections/repo'
import { hub } from '../gateway/hub'
import { coins } from '../market/coins'
import { refToRow, send } from '../telegram/api'
import { callConditions } from './availability'
import { callEvents } from './events'
import { type ReadResult, readCall } from './parse'
import { type CallRow, createCall, type SourceInput, setBotMessage, settleCall, upsertSource } from './repo'
import { glassesOn, ignoreKeyboard } from './status'
import { headline, statusMessage, ticketFromRow } from './text'
import { trackCall } from './tracker'

/**
 * A call's way through Sōba: read once (whoever sent it), saved for each person
 * who should get it, a status message for each in their Telegram chat, and a
 * card on their glasses. The status message is then edited in place.
 */

export interface Recipient {
  userId: string
  /** Their private chat with the bot (the status message goes there). */
  chatId: string
  /** Reply under this message (the forwarded call itself). */
  replyTo?: number
  /** They muted this caller: read and scored, never shown. */
  muted?: boolean
}

export type ReceiveResult = (ReadResult & { ok: false }) | { ok: true; calls: CallRow[]; title: string }

export async function receiveCall(input: {
  recipients: Recipient[]
  via: CallVia
  source: SourceInput | null
  sourceTitle: string
  postedAt: Date
  text: string
  image?: { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' }
}): Promise<ReceiveResult> {
  const read = await readCall({ text: input.text, sourceTitle: input.sourceTitle, image: input.image })
  if (!read.ok) return read
  const ticket = read.ticket
  if (input.source) await upsertSource(input.source)

  // The market price now (Hyperliquid), for the card and the scorecard's starting point.
  const listed = await coins.isListed(ticket.symbol).catch(() => false)
  if (listed) await coins.ready().catch(() => {})
  const price = listed ? coins.quote(ticket.symbol).price : null

  // Score only calls that can be judged fairly: a price, something to reach, and not already past it.
  const fair =
    price !== null &&
    (ticket.targets.length > 0 || ticket.stop !== null) &&
    !missedReason({ ...ticket, postedAt: input.postedAt }, price)

  const calls: CallRow[] = []
  for (const recipient of input.recipients) {
    let row = await createCall({
      userId: recipient.userId,
      ticket,
      via: input.via,
      sourceId: input.source?.id ?? null,
      sourceTitle: input.sourceTitle,
      postedAt: input.postedAt,
      priceAtCall: price,
      tracked: fair,
    })
    if (recipient.muted) {
      row = (await settleCall(row.id, 'ignored')) ?? row
      await logActivity({
        userId: recipient.userId,
        kind: 'call',
        status: 'done',
        summary: `Call from ${input.sourceTitle} (muted): ${headline(ticketFromRow(row))}`,
        detail: { callId: row.id, via: input.via, muted: true },
      }).catch(() => {})
      if (fair) trackCall(row)
      callEvents.emit('changed', { userId: recipient.userId })
      calls.push(row)
      continue
    }
    const conditions = await callConditions(recipient.userId)
    const sent = await send(
      recipient.chatId,
      statusMessage(row, glassesOn(recipient.userId), conditions),
      ignoreKeyboard(row.id, conditions, input.via === 'channel' ? (input.source?.id ?? null) : null),
      recipient.replyTo,
    )
    if (sent) {
      const ref = refToRow(sent)
      await setBotMessage(row.id, ref.botChatId, ref.botMessageId)
      row = { ...row, ...ref }
    }
    await logActivity({
      userId: recipient.userId,
      kind: 'call',
      status: 'done',
      summary: `Call from ${input.sourceTitle}: ${headline(ticketFromRow(row))}`,
      detail: { callId: row.id, via: input.via },
    }).catch(() => {})
    hub.publishActivity(recipient.userId)
    if (fair) trackCall(row)
    callEvents.emit('changed', { userId: recipient.userId, arrived: row.id })
    calls.push(row)
  }
  return { ok: true, calls, title: headline(ticket) }
}
