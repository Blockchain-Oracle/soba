import type { BadgeTone } from '@/components/ui/badge'
import type { ActivityDto } from './api'

/** What each kind of Activity row is called, everywhere it is listed. */
export const KIND_LABEL: Record<string, string> = {
  close: 'Closed',
  margin: 'Margin changed',
  stop: 'Stop set',
  clearStop: 'Stop removed',
  target: 'Target set',
  clearTarget: 'Target removed',
  leverage: 'Leverage changed',
  open: 'Opened',
  reduce: 'Reduced',
  cancel: 'Cancelled',
  sell: 'Sold',
  buy: 'Bought',
  fill: 'Filled',
  send: 'Sent',
  swap: 'Swapped',
  transfer: 'Moved',
  alert: 'Alert',
  shortcut: 'Shortcut',
  call: 'Call',
  copy: 'Copied',
  connect: 'Connected',
  disconnect: 'Disconnected',
  trading: 'Trading',
}

/** How an Activity row ended, as a small badge (shortcut runs have their own outcomes). */
export function activityBadge(status: ActivityDto['status']): { tone: BadgeTone; label: string } {
  switch (status) {
    case 'failed':
      return { tone: 'down', label: 'Not done' }
    case 'partial':
      return { tone: 'warn', label: 'Partly done' }
    case 'pending':
      return { tone: 'accent', label: 'Waiting' }
    case 'muted':
      return { tone: 'neutral', label: 'Muted' }
    case 'proposed':
      return { tone: 'accent', label: 'Asked' }
    case 'expired':
      return { tone: 'neutral', label: 'Expired' }
    case 'skipped':
      return { tone: 'neutral', label: 'Skipped' }
    case 'notified':
      return { tone: 'accent', label: 'Notified' }
    default:
      return { tone: 'up', label: 'Done' }
  }
}
