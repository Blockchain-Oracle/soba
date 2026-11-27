import type { Mode } from './card'
import type { EntryRules } from './trade'
import { VENUES, type VenueId } from './venues'

/** Product permissions. Plain data: safe to import from the public website. */
export type Network = 'real' | 'practice'
export type Surface = 'web' | 'lens' | 'voice' | 'telegram' | 'companion'
export const ACTIONS = [
  'read',
  'connect',
  'manage',
  'open',
  'close',
  'stop',
  'target',
  'margin',
  'leverage',
  'cancel',
  'bet',
  'claim',
  'swap',
  'move',
  'send',
  'deposit',
  'earn',
  'copy-call',
] as const
export type Action = (typeof ACTIONS)[number]
export type LoginState =
  | 'none'
  | 'demo'
  | 'broken'
  | 'region-blocked'
  | 'paused'
  | 'approval-expired'
  | 'agent-removed'
  | 'read-only'
  | 'trading'
export type Fix =
  | 'switch:real'
  | 'wallet:switch'
  | `app:${VenueId}#trading`
  | `resume:${VenueId}`
  | 'web:action'
  | 'lens:copy'
export interface Condition {
  id: string
  copy: string
  fix: Fix | null
  fixCopy: string | null
  show: 'dim'
  noFix?: string
  app: VenueId
  network: Network
  connectionId?: string
}
export interface Login {
  restriction?: 'region-unverified' | 'service-unconfigured'
  /** Spot and perps are one balance here (Hyperliquid unified or portfolio margin): no Move between them. */
  oneBalance?: boolean
  state: LoginState
  connectionId?: string
  /** Verified adapter/session permissions; no secret or session token crosses the wire. */
  allows: Action[]
  warnings: string[]
}
export type Availability = { allowed: true; condition: null } | { allowed: false; condition: Condition }
export const networkOf = (mode: Mode): Network => (mode === 'live' ? 'real' : 'practice')
export const modeOf = (network: Network): Mode => (network === 'real' ? 'live' : 'test')
const PERPS: Action[] = [
  'read',
  'connect',
  'manage',
  'open',
  'close',
  'stop',
  'target',
  'margin',
  'leverage',
  'cancel',
  'swap',
  'move',
  'deposit',
  'earn',
  'copy-call',
]
const WALLET: Action[] = ['read', 'connect', 'swap', 'send', 'deposit', 'earn']
const ALL_ENTRIES: EntryRules = {
  types: ['market', 'limit', 'stop', 'twap'],
  isolated: true,
  protects: ['market', 'limit', 'stop'],
}
const NO_ENTRIES: EntryRules = { types: [], isolated: false, protects: [] }
export const PROVIDER: Record<
  VenueId,
  { practice: boolean; actions: readonly Action[]; practiceOff: readonly Action[]; entry: EntryRules }
> = {
  hyperliquid: { practice: true, actions: PERPS, practiceOff: ['earn'], entry: ALL_ENTRIES },
  // Money in (`36-money-readiness.md` §4): Binance moves Spot ⇄ Futures on Real only (no transfer API
  // on Demo); Bybit and OKX move Funding → trading on Real, and "deposit" in Practice is their own
  // practice top-up.
  binance: {
    practice: true,
    actions: PERPS,
    practiceOff: ['move', 'deposit', 'earn'],
    entry: { types: ['market', 'limit', 'stop'], isolated: true, protects: ['market'] },
  },
  bybit: {
    practice: true,
    actions: PERPS,
    practiceOff: ['move', 'earn'],
    entry: { types: ['market', 'limit', 'stop'], isolated: false, protects: ['market', 'limit', 'stop'] },
  },
  okx: {
    practice: true,
    actions: PERPS,
    practiceOff: ['move', 'earn'],
    entry: { types: ['market', 'limit', 'stop'], isolated: true, protects: ['market', 'limit', 'stop'] },
  },
  polymarket: {
    practice: false,
    actions: ['read', 'connect', 'bet', 'claim', 'cancel', 'deposit'],
    practiceOff: [],
    entry: NO_ENTRIES,
  },
  coinbase: {
    practice: false,
    actions: ['read', 'connect', 'swap', 'deposit'],
    practiceOff: [],
    entry: NO_ENTRIES,
  },
  gram: { practice: true, actions: WALLET, practiceOff: ['earn'], entry: NO_ENTRIES },
  trust: { practice: true, actions: WALLET, practiceOff: ['earn'], entry: NO_ENTRIES },
}
export const entryRules = (app: string): EntryRules => PROVIDER[app as VenueId]?.entry ?? NO_ENTRIES
export const supportsNetwork = (app: VenueId, mode: Mode): boolean =>
  mode === 'live' || PROVIDER[app].practice
export const LOGIN_ALLOWS: Record<LoginState, readonly Action[]> = {
  none: ['connect'],
  demo: ['read', 'connect'],
  broken: ['read', 'connect'],
  'region-blocked': ['read', 'connect'],
  paused: ['read', 'connect', 'deposit'],
  'approval-expired': ['read', 'connect', 'deposit'],
  'agent-removed': ['read', 'connect', 'deposit'],
  'read-only': ['read', 'connect', 'deposit', 'claim'],
  trading: ACTIONS,
}
/** Every intentional missing surface action is named and pinned by tests. */
export const SURFACE_GAPS = {
  lens: { claim: 'claim-needs-wallet', connect: 'connect-on-web' },
  voice: { claim: 'claim-needs-wallet', connect: 'connect-on-web' },
  telegram: {
    claim: 'claim-needs-wallet',
    connect: 'connect-on-web',
    'copy-call': 'copy-on-lens',
    open: 'action-on-web',
    manage: 'action-on-web',
    close: 'action-on-web',
    stop: 'action-on-web',
    target: 'action-on-web',
    margin: 'action-on-web',
    leverage: 'action-on-web',
    cancel: 'action-on-web',
    bet: 'action-on-web',
    swap: 'action-on-web',
    move: 'action-on-web',
    send: 'action-on-web',
    deposit: 'action-on-web',
    earn: 'action-on-web',
  },
  companion: {
    claim: 'claim-needs-wallet',
    connect: 'connect-on-web',
    'copy-call': 'copy-on-lens',
    open: 'action-on-web',
    manage: 'action-on-web',
    close: 'action-on-web',
    stop: 'action-on-web',
    target: 'action-on-web',
    margin: 'action-on-web',
    leverage: 'action-on-web',
    cancel: 'action-on-web',
    bet: 'action-on-web',
    swap: 'action-on-web',
    move: 'action-on-web',
    send: 'action-on-web',
    deposit: 'action-on-web',
    earn: 'action-on-web',
  },
  web: { 'copy-call': 'copy-on-lens' },
} as const satisfies Record<Surface, Partial<Record<Action, string>>>
// Existing exact-term shortcut approvals can be confirmed in Telegram. Direct call copying arrives in R6-10.
export const TELEGRAM_CONFIRM: readonly Action[] = [
  'close',
  'stop',
  'target',
  'margin',
  'leverage',
  'cancel',
  'bet',
  'open',
  'swap',
  'move',
  'earn',
  'send',
]
export const SURFACE = Object.fromEntries(
  Object.entries(SURFACE_GAPS).map(([surface, gaps]) => [surface, ACTIONS.filter((a) => !(a in gaps))]),
) as Record<Surface, Action[]>

export function condition(id: string, app: VenueId, network: Network, connectionId?: string): Condition {
  const name = VENUES[app].name
  const edit: Fix = `app:${app}#trading`
  const reasons: Record<string, [string, Fix | null, string | null]> = {
    'practice-none': [`${name} has no Practice account`, 'switch:real', 'Switch to Real'],
    'practice-action': ['This action needs a Real account', 'switch:real', 'Switch to Real'],
    'provider-action': [`Not available on ${name}`, null, null],
    none: [`Connect ${name} first`, edit, 'Connect'],
    demo: ['The public demo cannot trade', edit, 'Connect your account'],
    broken: [`${name} needs reconnecting`, edit, 'Reconnect'],
    'region-unverified': ['Checking Polymarket availability', 'app:polymarket#trading', 'Check again'],
    'service-unconfigured': ['Polymarket trading is unavailable', null, null],
    'region-blocked': [`${name} is unavailable here`, null, null],
    paused: [`Trading is paused on ${name}`, `resume:${app}`, 'Resume'],
    'approval-expired': [`${name} approval expired`, edit, 'Approve again'],
    'agent-removed': [`${name} approval was removed`, edit, 'Approve again'],
    'read-only': [`Trading is off on ${name}`, edit, 'Enable trading'],
    'permission-missing': [`${name} permission is missing`, edit, 'Check permissions'],
    'one-balance': ['Spot and perps share one balance here', null, null],
    'claim-needs-wallet': ['Claim with your wallet on the website', 'web:action', 'Open website'],
    'connect-on-web': [`Connect ${name} on the website`, edit, 'Open website'],
    'copy-on-lens': ['Review this call on your glasses', 'lens:copy', 'Open glasses'],
    'action-on-web': ['Review this action on the website', 'web:action', 'Open website'],
    'order-type': ['This order type is unavailable here', null, null],
    'account-margin': ['Choose cross for this account', null, null],
    'entry-protection': ['Set protection after this order fills', null, null],
  }
  const [copy, fix, fixCopy] = reasons[id] ?? reasons['provider-action']!
  return {
    id,
    copy,
    fix,
    fixCopy,
    show: 'dim',
    app,
    network,
    ...(connectionId ? { connectionId } : {}),
    ...(!fix ? { noFix: 'Provider or order constraint; choose another supported action.' } : {}),
  }
}

/** The first failure wins. Provider limits never masquerade as a missing login. */
export function availability(
  app: VenueId,
  network: Network,
  action: Action,
  login: Login,
  surface: Surface,
  operation: 'initiate' | 'confirm' = 'initiate',
): Availability {
  const p = PROVIDER[app]
  let id: string | undefined
  if (network === 'practice' && !p.practice) id = 'practice-none'
  else if (!p.actions.includes(action)) id = 'provider-action'
  else if (network === 'practice' && p.practiceOff.includes(action)) id = 'practice-action'
  else if (login.restriction && !['read', 'connect', 'claim'].includes(action)) id = login.restriction
  else if (!LOGIN_ALLOWS[login.state].includes(action)) id = login.state
  else if (action === 'move' && login.oneBalance) id = 'one-balance'
  else if (!['read', 'connect'].includes(action) && !login.allows.includes(action)) id = 'permission-missing'
  else if (!(operation === 'confirm' && surface === 'telegram' && TELEGRAM_CONFIRM.includes(action)))
    id = (SURFACE_GAPS[surface] as Partial<Record<Action, string>>)[action]
  return id
    ? { allowed: false, condition: condition(id, app, network, login.connectionId) }
    : { allowed: true, condition: null }
}
export const conditionLines = (c: Condition): string[] => [c.copy, ...(c.fixCopy ? [c.fixCopy] : [])]

/**
 * A fix as the glasses say it: in their own menu when they can do it (a world
 * switch), on the website otherwise, and nothing when there is no fix (never
 * the developer note).
 */
export function lensFixLine(c: Condition): string | null {
  if (!c.fixCopy) return null
  if (c.fix?.startsWith('switch:')) return `${c.fixCopy} in the menu`
  if (c.fix === 'lens:copy') return c.fixCopy
  return `${c.fixCopy} on the website`
}
/**
 * Where a fix happens on the website: the app's own Settings tab, in the world
 * the reason is about (the page switches to it), so a link from the lens or
 * Telegram lands on the exact login.
 */
export function fixHref(c: Condition): string | null {
  if (!c.fix) return null
  if (c.fix === 'lens:copy') return '/app/settings?tab=trading'
  const world = c.fix === 'switch:real' ? 'live' : modeOf(c.network)
  return `/app/${c.app}?${new URLSearchParams({ tab: 'settings', world })}`
}
