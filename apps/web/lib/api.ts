import type { GlassesSettings, MoneyRowStatus, ShortcutOutcome, WatchItem, WatchQuote } from '@soba/core'
import { API_ORIGIN } from './config'

/** A failed API call: the server's plain-words message, and how to fix it when it knows. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly fix?: string,
    readonly status?: number,
    /** The whole JSON answer, for callers that read more than the message (a trade's receipt). */
    readonly body?: Record<string, unknown>,
  ) {
    super(message)
  }
}

/** A message Sōba wrote for people (not a library's), safe to show as it is. */
export class PlainError extends Error {}

/**
 * What to show for any failure: Sōba's own words when it has them, a plain
 * line for a cancelled wallet prompt, otherwise the caller's fallback. Raw
 * library and wallet errors are never shown.
 */
export function friendlyError(err: unknown, fallback: string): string {
  if (err instanceof ApiError || err instanceof PlainError) return err.message
  const message = err instanceof Error ? err.message : String(err)
  if (/user rejected|denied|cancel/i.test(message))
    return 'You cancelled in your wallet. Nothing was changed.'
  return fallback
}

/** JSON calls to the Sōba API with the session cookie. Errors carry the server's message. */
export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  }).catch(() => {
    throw new ApiError('Sōba can’t be reached. Check your connection and try again.')
  })
  const data = (await response.json().catch(() => ({}))) as { error?: string; fix?: string } & Record<
    string,
    unknown
  >
  if (!response.ok) {
    throw new ApiError(data.error ?? 'Sōba couldn’t finish that. Try again.', data.fix, response.status, data)
  }
  return data as T
}

export interface ConnectionDto {
  id: string
  venue: string
  mode: 'live' | 'test'
  status: 'pending' | 'active' | 'error' | 'revoked'
  accountRef: string
  label: string | null
  lastError: string | null
  meta: {
    agentAddress?: string
    /** Hyperliquid: the name Sōba's agent was approved under (revoking reuses it). */
    agentName?: string
    validUntil?: number | null
    ipLocked?: boolean | null
    hedgeMode?: boolean
    /** Polymarket: the wallet checked to control the account (never a pasted address), the profile, and the trading session key's state. */
    owner?: string
    profileName?: string | null
    profileImage?: string | null
    accountCreatedAt?: string | null
    sessionAddress?: string | null
    sessionStatus?: 'pending' | 'active' | 'off'
    /** Trading paused on this login: it still shows its numbers but sends nothing. */
    tradingPaused?: boolean
    /** Wallets: the friendly address (TON), the networks the wallet allowed (EVM, CAIP-2), the app. */
    address?: string
    chains?: string[]
    walletApp?: string
    walletName?: string
  }
  createdAt: string
}

export interface ActivityDto {
  id: string
  connectionId: string | null
  venue: string | null
  mode: 'live' | 'test' | null
  kind: string
  /** `muted`: an alert that fired while alerts were muted. */
  /** Shortcut runs: how each ended (proposed, filled, failed, expired, skipped, notified). */
  /** Money sends (`money.ts`): sending, unknown, resting, cancelled too; the fine state is `detail.state`. */
  status: 'muted' | MoneyRowStatus | ShortcutOutcome
  summary: string
  detail: Record<string, unknown>
  createdAt: string
}

/** Someone the glasses can send to, with the amount they send. */
export interface ContactDto {
  id: string
  name: string
  family: 'ton' | 'evm'
  address: string
  asset: string
  chain: string | null
  amount: number
}

/** A network a contact can be saved for (EVM), with what can be sent on it. */
export interface ContactNetworkDto {
  key: string
  name: string
  native: string
  tokens: string[]
}

export interface GlassesDto {
  id: string
  label: string
  linkedAt: string
  lastSeenAt: string
  expiresAt: string
  online: boolean
}

export interface WalletDto {
  address: string
  chainId: number
  primary: boolean
  addedAt: string
}

export interface MeDto {
  viewMode: 'live' | 'test'
  glassesOnline: boolean
}

export interface ConfigDto {
  signIn: { wallet: boolean; email: boolean; google: boolean; telegram: boolean }
  devCodes: boolean
}

/** Alert rules and action sizes, and until when alerts are muted (null: on). */
export interface AlertPrefsDto {
  settings: GlassesSettings
  mutedUntil: number | null
  /** Voice works on this server (its speech and OpenAI keys are set). */
  voice?: boolean
}

export interface WatchlistDto {
  items: WatchItem[]
  quotes: WatchQuote[]
}
