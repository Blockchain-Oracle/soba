import {
  ExchangeClient,
  HttpTransport,
  InfoClient,
  SubscriptionClient,
  WebSocketTransport,
} from '@nktkas/hyperliquid'
import { SymbolConverter } from '@nktkas/hyperliquid/utils'
import type { Mode } from '@soba/core'
import { privateKeyToAccount } from 'viem/accounts'
import type { WatchPriority } from '../types'

/**
 * Shared Hyperliquid clients per network. Live = mainnet, Test = testnet.
 *
 * Hyperliquid lets one IP follow at most 10 users over WebSockets ("10 unique
 * users across user-specific websocket subscriptions", rate-limits doc), however
 * many sockets carry them. So user streams are a budget: the slots go to the
 * people who need them most (glasses, then open website tabs), and everyone
 * else is read over REST every few seconds instead (see watch.ts).
 */

/** User slots per IP and network. */
export const USER_SLOTS = 10

const http = {
  live: new HttpTransport({ isTestnet: false }),
  test: new HttpTransport({ isTestnet: true }),
}

export const info = {
  live: new InfoClient({ transport: http.live }),
  test: new InfoClient({ transport: http.test }),
}

const converters: Partial<Record<Mode, Promise<SymbolConverter>>> = {}

/** Asset ids and size decimals. Cached; refreshed when a symbol is missing (new listings). */
export async function converter(mode: Mode, symbol?: string): Promise<SymbolConverter> {
  converters[mode] ??= SymbolConverter.create({ transport: http[mode] })
  const conv = await converters[mode]
  if (symbol && conv.getAssetId(symbol) === undefined) {
    converters[mode] = SymbolConverter.create({ transport: http[mode] })
    return converters[mode]
  }
  return conv
}

/** Mids are cheap (weight 2) but read often while someone types a ticket: share one read for a moment. */
const MIDS_TTL_MS = 2_000
const mids: Partial<Record<Mode, { at: number; read: Promise<Record<string, string>> }>> = {}

/** A coin's mid price on this network now (Testnet prices are its own, far from mainnet). */
export async function midPrice(mode: Mode, symbol: string): Promise<number | null> {
  const held = mids[mode]
  if (!held || Date.now() - held.at > MIDS_TTL_MS) mids[mode] = { at: Date.now(), read: info[mode].allMids() }
  try {
    const price = Number((await (mids[mode] as { read: Promise<Record<string, string>> }).read)[symbol])
    return price > 0 ? price : null
  } catch {
    mids[mode] = undefined
    return null
  }
}

/** An exchange client that signs with the user's approved agent key (trade only, no withdrawals). */
export function agentExchange(mode: Mode, agentPrivateKey: `0x${string}`): ExchangeClient {
  return new ExchangeClient({ transport: http[mode], wallet: privateKeyToAccount(agentPrivateKey) })
}

/** Who wants a user's live stream: glasses outrank a website tab, which outranks background reads. */
export type StreamPriority = WatchPriority
const RANK: Record<StreamPriority, number> = { background: 0, viewer: 1, glasses: 2 }

interface Claim {
  user: string
  rank: number
  granted: boolean
  onGrant: (client: SubscriptionClient) => void
  onRevoke: () => void
}

export interface StreamSlot {
  setPriority: (priority: StreamPriority) => void
  release: () => void
}

/**
 * The user-stream budget for one network. Users are ranked by their most
 * urgent claim; on a tie, whoever holds a slot keeps it. Claims on the same
 * address share one slot. Losing a slot calls `onRevoke` (the watch falls back
 * to polling); winning one calls `onGrant` with the network's single socket.
 */
export class StreamSlots {
  private client: SubscriptionClient | null = null
  private readonly claims = new Set<Claim>()

  constructor(
    private readonly makeClient: () => SubscriptionClient,
    private readonly slots = USER_SLOTS,
  ) {}

  claim(
    user: string,
    priority: StreamPriority,
    onGrant: (client: SubscriptionClient) => void,
    onRevoke: () => void,
  ): StreamSlot {
    const claim: Claim = { user: user.toLowerCase(), rank: RANK[priority], granted: false, onGrant, onRevoke }
    this.claims.add(claim)
    this.rebalance()
    return {
      setPriority: (next) => {
        if (claim.rank === RANK[next] || !this.claims.has(claim)) return
        claim.rank = RANK[next]
        this.rebalance()
      },
      release: () => {
        if (!this.claims.delete(claim)) return
        this.rebalance()
      },
    }
  }

  /** Users holding a stream now (for tests and logs). */
  streaming(): string[] {
    return [...new Set([...this.claims].filter((c) => c.granted).map((c) => c.user))]
  }

  private rebalance(): void {
    const users = new Map<string, { rank: number; held: boolean }>()
    for (const c of this.claims) {
      const u = users.get(c.user) ?? { rank: -1, held: false }
      users.set(c.user, { rank: Math.max(u.rank, c.rank), held: u.held || c.granted })
    }
    const winners = new Set(
      [...users.entries()]
        .sort(([, a], [, b]) => b.rank - a.rank || Number(b.held) - Number(a.held))
        .slice(0, this.slots)
        .map(([user]) => user),
    )
    // Give slots back before handing them out, so the count never goes over.
    for (const c of this.claims) {
      if (c.granted && !winners.has(c.user)) {
        c.granted = false
        c.onRevoke()
      }
    }
    for (const c of this.claims) {
      if (!c.granted && winners.has(c.user)) {
        c.granted = true
        this.client ??= this.makeClient()
        c.onGrant(this.client)
      }
    }
  }
}

export const streamSlots: Record<Mode, StreamSlots> = {
  live: new StreamSlots(
    () => new SubscriptionClient({ transport: new WebSocketTransport({ isTestnet: false }) }),
  ),
  test: new StreamSlots(
    () => new SubscriptionClient({ transport: new WebSocketTransport({ isTestnet: true }) }),
  ),
}
