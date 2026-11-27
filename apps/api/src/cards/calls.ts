import {
  CALLS,
  type Card,
  type CardAction,
  GLYPH,
  type Mode,
  modeLabelFor,
  type Presets,
  VENUES,
  type VenueId,
} from '@soba/core'
import type { CallRow } from '../calls/repo'
import { entryText, headline, stopText, targetsText, ticketFromRow } from '../calls/text'
import { formatQty, formatUsdPrice } from './numbers'

/**
 * A Telegram call on the glasses: the ticket, the price now, and one copy per
 * app that can trade it ("Copy $25 on Bybit"), sized from the person's presets.
 * The read-back says exactly what opens. The server re-checks everything.
 */

const callCardId = (callId: string) => `call:${callId}`

function encodeCopy(callId: string, connectionId: string): string {
  return `copy|${callId}|${connectionId}`
}

export function decodeCopy(id: string): { callId: string; connectionId: string } | null {
  const [kind, callId, connectionId, extra] = id.split('|')
  if (kind !== 'copy' || !callId || !connectionId || extra !== undefined) return null
  return { callId, connectionId }
}

const ignoreActionId = (callId: string) => `callignore|${callId}`

export function decodeIgnore(id: string): string | null {
  const [kind, callId, extra] = id.split('|')
  return kind === 'callignore' && callId && extra === undefined ? callId : null
}

/** The leverage a copy uses: the call's (1x if it names none), capped by the person's maximum. */
export function copyLeverage(call: Pick<CallRow, 'leverage'>, presets: Presets): number {
  return Math.max(1, Math.min(Math.floor(call.leverage ?? 1), presets.copyMaxLeverage))
}

/**
 * Too late to copy: the price already reached the first target or the stop,
 * or the call was posted long ago (an old forward).
 */
export function missedReason(
  call: Pick<CallRow, 'postedAt' | 'side' | 'targets' | 'stop'>,
  price: number | null,
  now = Date.now(),
): string | null {
  if (now - call.postedAt.getTime() > CALLS.staleCallMs) {
    return `old call, posted ${call.postedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  }
  if (price === null) return null
  const long = call.side === 'long'
  const tp1 = call.targets[0]
  if (tp1 !== undefined && (long ? price >= tp1 : price <= tp1)) return 'price already past the first target'
  if (call.stop !== null && (long ? price <= call.stop : price >= call.stop))
    return 'price already past the stop'
  return null
}

export interface CopyVenue {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** The margin it copies with: the preset, or all that's free there when that's less (`36-` §5). */
  marginUsd?: number
}

export function callCard(input: {
  call: CallRow
  price: number | null
  venues: CopyVenue[]
  presets: Presets
  canTrade: boolean
  /** An app here lists the coin but has no money free to copy it. */
  noMoney?: boolean
  now?: number
}): Card {
  const { call, price, presets } = input
  const t = ticketFromRow(call)
  const missed = missedReason(call, price, input.now)
  const leverage = copyLeverage(call, presets)
  const margin = presets.copyMarginUsd

  const copies: CardAction[] =
    missed || !input.canTrade
      ? []
      : input.venues.map((v) => {
          const name = VENUES[v.venue].name
          const m = v.marginUsd ?? margin
          const all = m < margin
          const q = price ? (m * leverage) / price : null
          return {
            id: encodeCopy(call.id, v.connectionId),
            label: all ? `Copy $${m} on ${name} ${GLYPH.dot} all free` : `Copy $${m} on ${name}`,
            confirm: [
              { text: `Open ${t.symbol} ${t.side} ${leverage}x on ${name}`, tone: 'bright' },
              {
                text: `$${m} margin${all ? ' (all free)' : ''}${q ? ` ${GLYPH.dot} ~${formatQty(q)} ${t.symbol}` : ''} at market${
                  price ? ` ~${formatUsdPrice(price)}` : ''
                }`,
                tone: 'normal',
              },
              {
                text: [
                  t.stop !== null ? `stop ${formatUsdPrice(t.stop)}` : 'no stop',
                  t.targets[0] !== undefined ? `take profit ${formatUsdPrice(t.targets[0])}` : null,
                ]
                  .filter(Boolean)
                  .join(` ${GLYPH.dot} `),
                tone: 'normal',
              },
              { text: `${name} ${GLYPH.dot} ${modeLabelFor(v.venue, v.mode)}`, tone: 'dim' },
            ],
          }
        })

  const foot = missed
    ? missed
    : !input.canTrade
      ? 'read-only: the demo can’t copy'
      : copies.length === 0
        ? input.noMoney
          ? 'no money free to copy it · add money'
          : `no app here trades ${t.symbol}`
        : `from ${call.sourceTitle}`

  return {
    id: callCardId(call.id),
    kind: 'call',
    title: 'Telegram call',
    body: [
      { text: `${headline(t)}${price ? ` ${GLYPH.dot} now ${formatUsdPrice(price)}` : ''}`, tone: 'bright' },
      { text: `${entryText(t)} ${GLYPH.dot} ${stopText(t)}`, tone: 'normal' },
      { text: targetsText(t), tone: 'normal' },
      { text: foot, tone: missed ? 'normal' : 'dim' },
    ],
    actions: [
      ...copies.slice(0, 7),
      {
        id: ignoreActionId(call.id),
        label: 'Ignore this call',
        confirm: [
          { text: 'Ignore this call?', tone: 'bright' },
          { text: 'It leaves your glasses', tone: 'dim' },
        ],
      },
    ],
  }
}
