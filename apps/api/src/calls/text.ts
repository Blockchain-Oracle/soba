import type { Condition } from '@soba/core'
import { CALLS, modeLabelFor, type Ticket, VENUES, type VenueId } from '@soba/core'
import { formatQty, formatUsdPrice } from '../cards/numbers'
import { html } from '../telegram/api'
import type { CallRow } from './repo'

/**
 * Words for a call: the ticket in one line, and the bot's status message that
 * is edited in place as the call moves (on the glasses, copied, target hit).
 */

export function ticketFromRow(row: CallRow): Ticket {
  return {
    symbol: row.symbol,
    side: row.side,
    leverage: row.leverage,
    entryLow: row.entryLow,
    entryHigh: row.entryHigh,
    stop: row.stop,
    targets: row.targets,
  }
}

/** "SOL long 3x" */
export function headline(t: Ticket): string {
  return `${t.symbol} ${t.side}${t.leverage ? ` ${formatQty(t.leverage)}x` : ''}`
}

/** "entry 180–184" or "entry at market" */
export function entryText(t: Ticket): string {
  if (t.entryLow === null || t.entryHigh === null) return 'entry at market'
  return t.entryLow === t.entryHigh
    ? `entry ${formatUsdPrice(t.entryLow)}`
    : `entry ${formatUsdPrice(t.entryLow)}–${formatUsdPrice(t.entryHigh)}`
}

export function stopText(t: Ticket): string {
  return t.stop === null ? 'no stop' : `stop ${formatUsdPrice(t.stop)}`
}

export function targetsText(t: Ticket): string {
  return t.targets.length ? `targets ${t.targets.map(formatUsdPrice).join(' · ')}` : 'no targets'
}

function statusLine(row: CallRow, onGlasses: boolean, conditions: Condition[]): string {
  switch (row.status) {
    case 'armed':
      if (conditions.length)
        // One line per distinct reason: the same one on two apps ("Review this call on your glasses") reads once.
        return [...new Set(conditions.map((c) => [c.copy, c.fixCopy].filter(Boolean).join(' · ')))].join('\n')
      return onGlasses
        ? '📥 On your glasses now. Copy it there, or here.'
        : '📥 Your glasses are off. Copy it here, or later on them.'
    case 'copied': {
      const venue = row.copyVenue ? VENUES[row.copyVenue as VenueId].name : 'your app'
      const mode =
        row.copyVenue && row.copyMode ? ` ${modeLabelFor(row.copyVenue as VenueId, row.copyMode)}` : ''
      const fill =
        row.copySize !== null && row.copyFillPrice !== null
          ? `: ${formatQty(row.copySize)} ${row.symbol} at ${formatUsdPrice(row.copyFillPrice)}`
          : ''
      return `✅ Copied on ${venue}${mode}${fill}.`
    }
    case 'ignored':
      return 'Ignored.'
    case 'expired':
      return `Left your glasses after ${CALLS.armedMs / 3_600_000} hours, not copied.`
  }
}

function outcomeLine(row: CallRow): string | null {
  const t = ticketFromRow(row)
  switch (row.outcome) {
    case 'tp1':
      return `🎯 First target ${formatUsdPrice(t.targets[0] ?? 0)} reached.`
    case 'stop':
      return `🛑 Stop ${formatUsdPrice(t.stop ?? 0)} reached first.`
    case 'expired':
      return `No target or stop within ${CALLS.trackForMs / 86_400_000} days.`
    case 'untracked':
      return null
    case 'open':
      return row.priceAtCall !== null ? `Price when it came in: ${formatUsdPrice(row.priceAtCall)}.` : null
  }
}

/** The bot's message for one call, as it stands now. */
export function statusMessage(row: CallRow, onGlasses: boolean, conditions: Condition[] = []): string {
  const t = ticketFromRow(row)
  return [
    `<b>${html(headline(t))}</b>`,
    html([entryText(t), stopText(t), targetsText(t)].join(' · ')),
    `From <i>${html(row.sourceTitle)}</i>`,
    '',
    html(statusLine(row, onGlasses, conditions)),
    outcomeLine(row) ? html(outcomeLine(row) as string) : null,
  ]
    .filter((line) => line !== null)
    .join('\n')
}
