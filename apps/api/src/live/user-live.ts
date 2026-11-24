import { type Card, DECK, VENUE_ORDER, VENUES } from '@soba/core'
import { accountCard } from '../cards/accounts'
import { buildDeck, type DeckUser, deviceCard, howToCard } from '../cards/deck'
import { byUrgency, decodeAction, liveSessionCard, positionCard } from '../cards/positions'
import { activeConnections, type ConnectionRow, logActivity } from '../connections/repo'
import { hub } from '../gateway/hub'
import { readSecret } from '../vault'
import { openWatch } from '../venues/registry'
import type { AccountSnapshot, ActionResult, VenueWatch } from '../venues/types'

/** How long a (re)connecting pair of glasses waits for the first venue data. */
const FIRST_DATA_WAIT_MS = 2_500

/** A pair of open glasses for this user. */
export interface GlassesSink {
  deckUser(): DeckUser | null
  pushDeck(cards: Card[]): void
}

/**
 * Everything live for one user: the venue streams for their connections, the
 * latest snapshots and the deck their glasses show. Streams run only while at
 * least one pair of glasses is open, so idle users cost nothing.
 */
export class UserLive {
  private readonly sinks = new Set<GlassesSink>()
  private readonly watches = new Map<string, { watch: VenueWatch; conn: ConnectionRow }>()
  private readonly snapshots = new Map<string, AccountSnapshot>()
  private connections: ConnectionRow[] = []
  private lastStructure = ''
  private pushTimer: ReturnType<typeof setTimeout> | null = null
  private lastPushAt = 0
  /** Connection syncs run one at a time so two can't start duplicate streams. */
  private syncing: Promise<void> = Promise.resolve()

  constructor(private readonly userId: string) {}

  async attach(sink: GlassesSink): Promise<void> {
    this.sinks.add(sink)
    if (this.sinks.size === 1) await this.syncConnections()
    // Don't push a deck without positions: the glasses would lose their place
    // (and a tap could land on the wrong card). Wait briefly for first data.
    await this.firstSnapshots()
    sink.pushDeck(this.deckFor(sink))
  }

  private async firstSnapshots(): Promise<void> {
    const deadline = Date.now() + FIRST_DATA_WAIT_MS
    while (Date.now() < deadline && [...this.watches.keys()].some((id) => !this.snapshots.has(id))) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  detach(sink: GlassesSink): void {
    this.sinks.delete(sink)
    if (this.sinks.size === 0) this.stopAll()
  }

  /** Call after a connection is added, removed or changes status. */
  async connectionsChanged(): Promise<void> {
    if (this.sinks.size === 0) return
    await this.syncConnections()
    this.pushNow()
  }

  deckFor(sink: GlassesSink): Card[] {
    const user = sink.deckUser()
    if (!user) return []
    if (this.connections.length === 0) return buildDeck(user, 0)
    const snapshots = [...this.snapshots.values()]
    const positions = snapshots
      .flatMap((s) => s.positions)
      .sort(byUrgency)
      .slice(0, DECK.maxPositionCards)
    const accounts = [...snapshots]
      .sort((a, b) => VENUE_ORDER.indexOf(a.venue) - VENUE_ORDER.indexOf(b.venue))
      .map(accountCard)
      .filter((card): card is Card => card !== null)
    return [
      liveSessionCard({
        firstName: user.firstName,
        snapshots,
        connectedApps: new Set(this.connections.map((c) => c.venue)).size,
      }),
      ...positions.map(positionCard),
      ...accounts,
      howToCard(),
      deviceCard(user),
    ]
  }

  async execute(actionId: string): Promise<{ result: ActionResult; title: string }> {
    const decoded = decodeAction(actionId)
    if (!decoded)
      return { title: 'Sōba', result: { ok: false, headline: 'That action is no longer available' } }
    const entry = this.watches.get(decoded.connectionId)
    const snapshot = this.snapshots.get(decoded.connectionId)
    const { instrument, side } = decoded.action
    const position = snapshot?.positions.find((p) => p.instrument === instrument && p.side === side)
    if (!entry || !position) {
      return {
        title: 'Sōba',
        result: { ok: false, headline: 'Position not found', detail: 'It may have closed' },
      }
    }
    const { conn, watch } = entry
    const title = VENUES[conn.venue].name
    const result: ActionResult = watch.execute
      ? await watch.execute(decoded.action, position)
      : {
          ok: false,
          headline: 'This connection is read-only',
          detail: 'Approve Sōba on the website to trade',
        }
    await logActivity({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: decoded.action.kind,
      status: result.ok ? 'done' : 'failed',
      summary: [result.headline, result.detail].filter(Boolean).join(' · '),
      detail: { action: decoded.action, venueRef: result.venueRef ?? null },
    })
    void entry.watch.refresh()
    return { result, title }
  }

  private syncConnections(): Promise<void> {
    this.syncing = this.syncing
      .then(() => this.doSync())
      .catch((error) => {
        console.warn(`[live] sync failed: ${String(error).slice(0, 120)}`)
      })
    return this.syncing
  }

  private async doSync(): Promise<void> {
    this.connections = await activeConnections(this.userId)
    const wanted = new Map(this.connections.map((c) => [c.id, c]))
    for (const [id, entry] of this.watches) {
      if (!wanted.has(id)) {
        entry.watch.stop()
        this.watches.delete(id)
        this.snapshots.delete(id)
      }
    }
    for (const conn of this.connections) {
      if (this.watches.has(conn.id) || this.sinks.size === 0) continue
      const watch = await this.startWatch(conn)
      if (watch) this.watches.set(conn.id, { watch, conn })
    }
  }

  private async startWatch(conn: ConnectionRow): Promise<VenueWatch | null> {
    const onSnapshot = (snapshot: AccountSnapshot) => {
      if (!this.watches.has(conn.id)) return
      this.snapshots.set(conn.id, snapshot)
      this.schedulePush()
    }
    const onError = (message: string) => console.warn(`[live] ${conn.venue} ${conn.id}: ${message}`)
    try {
      const secret = conn.secretId ? await readSecret(this.userId, conn.secretId) : null
      return openWatch(conn, secret, onSnapshot, onError)
    } catch (error) {
      onError(`couldn't start: ${String(error).slice(0, 120)}`)
      return null
    }
  }

  private stopAll(): void {
    for (const { watch } of this.watches.values()) watch.stop()
    this.watches.clear()
    this.snapshots.clear()
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.pushTimer = null
  }

  /** Structure = which positions exist and their stops; anything else is a price tick. */
  private structure(): string {
    return [...this.snapshots.values()]
      .flatMap((s) => s.positions.map((p) => `${p.connectionId}:${p.instrument}:${p.side}:${p.stopPrice}`))
      .sort()
      .join('|')
  }

  private schedulePush(): void {
    const structure = this.structure()
    if (structure !== this.lastStructure) {
      this.lastStructure = structure
      this.pushNow()
      return
    }
    if (this.pushTimer) return
    const wait = Math.max(0, DECK.priceUpdateThrottleMs - (Date.now() - this.lastPushAt))
    this.pushTimer = setTimeout(() => this.pushNow(), wait)
  }

  private pushNow(): void {
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.pushTimer = null
    this.lastPushAt = Date.now()
    for (const sink of this.sinks) sink.pushDeck(this.deckFor(sink))
    this.publishSummary()
  }

  /** The numbers behind the session card, for the website's glasses page. */
  private publishSummary(): void {
    const snapshots = [...this.snapshots.values()]
    const positions = snapshots.flatMap((s) => s.positions)
    const values = snapshots.map((s) => s.accountValueUsd).filter((v): v is number => v !== null)
    hub.publishSummary(this.userId, {
      pnlUsd: positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0),
      positions: positions.length,
      apps: new Set(this.connections.map((c) => c.venue)).size,
      valueUsd: values.length ? values.reduce((sum, v) => sum + v, 0) : null,
      at: Date.now(),
    })
  }
}

const registry = new Map<string, UserLive>()

export function liveFor(userId: string): UserLive {
  let live = registry.get(userId)
  if (!live) {
    live = new UserLive(userId)
    registry.set(userId, live)
  }
  return live
}
