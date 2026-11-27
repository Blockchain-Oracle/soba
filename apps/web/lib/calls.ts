import type { CallDto } from '@soba/core'
import { modeTagFor, VENUES, type VenueId } from '@soba/core'
import { coinPrice } from '@/lib/format'

/** How a Telegram call reads on the website: its trade in one line, where it stands, and how it went. */
const price = (n: number | null) => (n === null ? null : coinPrice(n))

export function ticketLine(call: CallDto): string {
  const t = call.ticket
  const entry =
    t.entryLow === null || t.entryHigh === null
      ? 'entry at market'
      : t.entryLow === t.entryHigh
        ? `entry ${price(t.entryLow)}`
        : `entry ${price(t.entryLow)}–${price(t.entryHigh)}`
  return [
    entry,
    t.stop !== null ? `stop ${price(t.stop)}` : null,
    t.targets.length ? `targets ${t.targets.map(price).join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function statusChip(call: CallDto): { text: string; tone: 'action' | 'neutral' | 'muted' } {
  switch (call.status) {
    case 'armed':
      return { text: 'On your glasses', tone: 'action' }
    case 'copied': {
      if (!call.copy) return { text: 'Copied', tone: 'neutral' }
      const venue = VENUES[call.copy.venue as VenueId]
      const where = `${venue.name} ${modeTagFor(call.copy.venue as VenueId, call.copy.mode)}`
      return { text: `Copied on ${where}`, tone: 'neutral' }
    }
    case 'ignored':
      return { text: 'Ignored', tone: 'muted' }
    case 'expired':
      return { text: 'Not copied', tone: 'muted' }
  }
}

export function outcomeChip(call: CallDto): { text: string; tone: 'up' | 'down' | 'muted' } | null {
  switch (call.outcome) {
    case 'tp1':
      return { text: 'First target hit', tone: 'up' }
    case 'stop':
      return { text: 'Stop hit first', tone: 'down' }
    case 'open':
      return { text: 'Playing out', tone: 'muted' }
    case 'expired':
      return { text: 'No result in 7 days', tone: 'muted' }
    case 'untracked':
      return null
  }
}

/** Recent calls: what arrived, from whom, what you did, and how it played out. */
