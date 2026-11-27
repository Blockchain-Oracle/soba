import { type Action, type Login, type LoginState, PROVIDER, VENUES } from '@soba/core'
import type { ConnectionRow } from '../connections/repo'
import type { VenueWatch } from '../venues/types'

export interface LoginEvidence {
  demo?: boolean
  /** undefined means no current observation; null means confirmed recovery. */
  broken?: string | null
  regionBlocked?: boolean
  restriction?: Login['restriction']
  walletReady?: boolean
  walletSwapReady?: boolean
  /** Hyperliquid unified or portfolio margin: spot and perps are one balance, nothing to move between. */
  oneBalance?: boolean
  now?: number
}

/** Ordered facts, not guesses from an account label or the age of a database row. */
export function loginOf(
  conn: ConnectionRow | null | undefined,
  watch?: VenueWatch | null,
  evidence: LoginEvidence = {},
): Login {
  if (!conn || !['active', 'error'].includes(conn.status))
    return { state: 'none', allows: ['connect'], warnings: [] }
  const now = evidence.now ?? Date.now()
  const meta = conn.meta
  const wallet = VENUES[conn.venue].kind === 'wallet'
  const paper = conn.venue === 'hyperliquid' && meta.paper !== undefined
  const allows: Action[] = ['read', 'connect']
  // A running adapter is stronger evidence than persisted permissions. Cold readers use checked facts.
  const tradingKey =
    Boolean(conn.secretId) && (conn.venue !== 'polymarket' || meta.sessionStatus === 'active')
  if (watch?.execute || (!watch && (tradingKey || paper) && PROVIDER[conn.venue].actions.includes('open')))
    allows.push('manage', 'close', 'stop', 'target', 'margin', 'leverage')
  if (watch?.open || (!watch && (tradingKey || paper) && PROVIDER[conn.venue].actions.includes('open')))
    allows.push('open', 'copy-call')
  if (watch?.executePrediction || (!watch && tradingKey && conn.venue === 'polymarket')) allows.push('bet')
  if (watch?.cancel || (!watch && tradingKey && conn.venue !== 'coinbase')) allows.push('cancel')
  if (
    watch?.swap ||
    (wallet && evidence.walletReady === true && evidence.walletSwapReady === true) ||
    (!watch && tradingKey && (meta.spot === true || conn.venue === 'hyperliquid'))
  )
    allows.push('swap')
  if (
    evidence.oneBalance !== true &&
    (watch?.transfer || (!watch && tradingKey && (meta.transfer === true || conn.venue === 'hyperliquid')))
  )
    allows.push('move')
  if (watch?.earnMove || (wallet && evidence.walletReady === true)) allows.push('earn')
  if (watch?.depositAddress || wallet) allows.push('deposit')
  if (wallet && evidence.walletReady === true) allows.push('send')
  if (conn.venue === 'polymarket') allows.push('claim')
  const check = meta.agentCheck as
    | { address?: string; present?: boolean; validUntil?: number | null }
    | undefined
  const matches =
    typeof check?.address === 'string' &&
    check.address.toLowerCase() === String(meta.agentAddress ?? '').toLowerCase()
  const expiry = Math.min(
    typeof meta.validUntil === 'number' ? meta.validUntil : Infinity,
    matches && typeof check?.validUntil === 'number' ? check.validUntil : Infinity,
  )
  const states: [boolean, LoginState][] = [
    [evidence.demo === true, 'demo'],
    [
      evidence.broken !== undefined
        ? evidence.broken !== null
        : conn.status === 'error' && meta.regionBlocked !== true,
      'broken',
    ],
    [evidence.regionBlocked ?? meta.regionBlocked === true, 'region-blocked'],
    [meta.tradingPaused === true, 'paused'],
    [expiry <= now, 'approval-expired'],
    [matches && check?.present === false, 'agent-removed'],
    [!allows.some((a) => !['read', 'connect', 'deposit', 'claim'].includes(a)), 'read-only'],
  ]
  const state = states.find(([yes]) => yes)?.[1] ?? 'trading'
  const warnings: string[] = []
  if (expiry > now && expiry - now <= 7 * 86_400_000) warnings.push('Approval ends within 7 days')
  if (
    conn.venue === 'bybit' &&
    conn.mode === 'live' &&
    (meta.ipLocked === false || typeof meta.keyExpiresAt === 'number')
  ) {
    const at = meta.keyExpiresAt
    warnings.push(
      typeof at === 'number'
        ? at > now
          ? `Key expiry reported: ${new Date(at).toISOString().slice(0, 10)}`
          : 'Check key expiry on Bybit'
        : 'Unlocked Bybit keys expire after 90 days',
    )
  }
  if (conn.venue === 'okx' && conn.mode === 'live' && meta.ipLocked === false && tradingKey) {
    const last = meta.lastPrivateUseAt
    if (typeof last !== 'number' || now - last >= 7 * 86_400_000)
      warnings.push('OKX keys may expire after 14 idle days')
  }
  return {
    state,
    connectionId: conn.id,
    allows,
    warnings,
    ...(evidence.restriction ? { restriction: evidence.restriction } : {}),
    ...(evidence.oneBalance ? { oneBalance: true } : {}),
  }
}

/** Only explicit geographic provider language counts. A bare 403 can be rate limiting. */
export function geographicRefusal(message: string): boolean {
  return /(?:country|region).{0,35}(?:restricted|prohibited|not supported)|(?:restricted|prohibited).{0,35}(?:country|region)|IP address.{0,30}(?:United States|U\.S\.)/i.test(
    message,
  )
}
