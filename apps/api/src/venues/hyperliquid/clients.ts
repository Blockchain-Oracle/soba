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

/**
 * Shared Hyperliquid clients per network. Live = mainnet, Test = testnet.
 * One WebSocket carries at most 10 unique users (SDK docs), so subscriptions
 * are spread over a small pool of sockets per network.
 */

const USERS_PER_SOCKET = 8
const isTestnet = (mode: Mode) => mode === 'test'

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

/** An exchange client that signs with the user's approved agent key (trade only, no withdrawals). */
export function agentExchange(mode: Mode, agentPrivateKey: `0x${string}`): ExchangeClient {
  return new ExchangeClient({ transport: http[mode], wallet: privateKeyToAccount(agentPrivateKey) })
}

interface PooledSocket {
  client: SubscriptionClient
  users: Set<string>
}

const pools: Record<Mode, PooledSocket[]> = { live: [], test: [] }

export function subscriptionFor(
  mode: Mode,
  user: string,
): { client: SubscriptionClient; release: () => void } {
  const key = user.toLowerCase()
  let socket = pools[mode].find((s) => s.users.has(key) || s.users.size < USERS_PER_SOCKET)
  if (!socket) {
    const transport = new WebSocketTransport({ isTestnet: isTestnet(mode) })
    socket = { client: new SubscriptionClient({ transport }), users: new Set() }
    pools[mode].push(socket)
  }
  socket.users.add(key)
  const held = socket
  return {
    client: held.client,
    release: () => {
      held.users.delete(key)
    },
  }
}
