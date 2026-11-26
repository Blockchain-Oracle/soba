import { randomUUID } from 'node:crypto'
import { TRADE } from '@soba/core'

export interface HeldTicket<T> {
  ticket: T
  /** What was heard, for a spoken one (kept in Activity). */
  heard?: string
  expiresAt: number
}

/**
 * Checked tickets waiting for their confirm. Each is used once and only while
 * fresh: a confirm that comes late, or twice, finds nothing and runs nothing.
 * Nothing about the order leaves the server; the surface only holds the id.
 */
export class TicketBook<T> {
  private readonly held = new Map<string, HeldTicket<T>>()

  hold(ticket: T, options: { heard?: string; ttlMs?: number } = {}): { id: string; expiresAt: number } {
    const now = Date.now()
    for (const [id, h] of this.held) if (h.expiresAt < now) this.held.delete(id)
    // Insertion order: the oldest go first when someone keeps preparing without confirming.
    while (this.held.size >= TRADE.maxTickets) {
      const oldest = this.held.keys().next().value
      if (oldest === undefined) break
      this.held.delete(oldest)
    }
    const id = randomUUID()
    const expiresAt = now + (options.ttlMs ?? TRADE.ticketTtlMs)
    this.held.set(id, { ticket, heard: options.heard, expiresAt })
    return { id, expiresAt }
  }

  /** The ticket, once. Null when unknown, already used, or expired. */
  take(id: string): HeldTicket<T> | null {
    const held = this.held.get(id)
    this.held.delete(id)
    return held && held.expiresAt >= Date.now() ? held : null
  }
}
