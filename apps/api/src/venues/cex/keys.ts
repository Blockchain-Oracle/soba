import type { Mode } from '@soba/core'
import { AuthenticationError, type Exchange, NetworkError, PermissionDenied } from 'ccxt'
import {
  type CexAccountFacts,
  type CexCredentials,
  type CexVenue,
  maskKey,
  OKX_REGIONS,
  userClient,
} from './exchange'

/**
 * Checks a pasted exchange key with the exchange itself before Sōba stores it.
 * The rule: Sōba holds keys that can trade, and at most move money between the
 * user's own wallets on that exchange (spot ↔ futures, Earn). Anything that lets
 * money leave the account (withdrawals, transfers to other accounts, P2P,
 * payments, cards, borrowing) gets the key refused.
 */
/** One line of the safety receipt: something the exchange itself reported about the key. */
interface ReportLine {
  label: string
  status: 'pass' | 'warn' | 'info'
  detail?: string
}

export interface KeyCheck {
  ok: boolean
  /** What the exchange said, line by line, shown to the user before they leave the flow. */
  report: ReportLine[]
  /** What's wrong, in plain words (only when ok is false). */
  problem?: string
  /** What to change on the exchange to fix it. */
  fix?: string
  /** Public label for the account: "UID 1234", "key …f3a9". */
  accountRef: string
  /** Whether the key is locked to an IP list; null when the exchange can't tell us (demo). */
  ipLocked: boolean | null
  facts: CexAccountFacts
  /**
   * This host doesn't know the key: `sure` (the exchange's "unknown key" code) or
   * `maybe` (refused for a reason that can also mean an IP or permission limit).
   * Detection then tries the other account type.
   */
  unknown?: 'sure' | 'maybe'
}

type Raw = Record<string, unknown>

function ipLine(locked: boolean | null, unlockedNote: string): ReportLine {
  if (locked === null)
    return { label: 'IP lock', status: 'info', detail: 'Not reported for this account type' }
  return locked
    ? { label: 'Locked to Sōba’s server', status: 'pass' }
    : { label: 'Not locked to an IP', status: 'warn', detail: unlockedNote }
}
type Call = (params?: Raw) => Promise<Raw>

const refuse = (problem: string, fix: string, accountRef = '', unknown?: KeyCheck['unknown']): KeyCheck => ({
  ok: false,
  report: [],
  problem,
  fix,
  accountRef,
  ipLocked: null,
  facts: {},
  ...(unknown ? { unknown } : {}),
})

async function checkKey(venue: CexVenue, mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
  let exchange: Exchange | null = null
  try {
    // OKX keys only work on the host of the regional site they were made on.
    if (venue === 'okx') return await checkOkxAnyRegion(mode, creds)
    exchange = await userClient(venue, mode, creds)
    switch (venue) {
      case 'binance':
        return await checkBinance(exchange, mode, creds)
      case 'bybit':
        return await checkBybit(exchange, mode, creds)
      case 'coinbase':
        return await checkCoinbase(exchange, creds)
      default:
        return refuse('Sōba does not connect this exchange yet.', '')
    }
  } catch (error) {
    // The exchange's own error code, in plain words, when it says one.
    const known = keyReason(venue, mode, String((error as Error)?.message ?? error))
    if (known) return refuse(known.problem, known.fix, '', known.unknown)
    if (error instanceof AuthenticationError || error instanceof PermissionDenied) {
      return refuse(
        `${EXCHANGE_NAME[venue]} doesn’t recognise this key.`,
        venue === 'coinbase'
          ? 'Paste the key name and private key exactly as downloaded, or paste the whole key file.'
          : UNKNOWN_FIX,
        '',
        'sure',
      )
    }
    if (error instanceof NetworkError) {
      return refuse("Couldn't reach the exchange.", 'Try again in a moment.')
    }
    return refuse('The exchange returned an error.', String((error as Error)?.message ?? error).slice(0, 140))
  } finally {
    void exchange?.close()
  }
}

/** A key Sōba won't hold: what's wrong and how to fix it on the exchange. */
export type Refusal = { problem: string; fix: string; unknown?: KeyCheck['unknown'] }

const EXCHANGE_NAME: Record<CexVenue, string> = {
  binance: 'Binance',
  bybit: 'Bybit',
  okx: 'OKX',
  coinbase: 'Coinbase',
}
/** The fix for a key no host knows (`11-connect-exchanges.md` §6.4). */
const UNKNOWN_FIX =
  'Copy the API key again, the whole line. If you made it a while ago, it may have been deleted: make a new one.'
/** OKX's "this host doesn't know the key" codes: try the next region, then the other account type. */
const OKX_UNKNOWN = /\b501(11|12|19)\b|Invalid OK-ACCESS-KEY|API key doesn.t exist/i

/**
 * Why an exchange refused a key, from its own error code (CCXT passes the
 * exchange's JSON through in the message). Null when the code isn't one we
 * know, so the caller keeps its general wording.
 */
function keyReason(venue: CexVenue, mode: Mode, message: string): Refusal | null {
  const demo = mode === 'test'
  const network = demo ? 'Demo Trading' : 'your real account'
  const ip = {
    problem: 'This key only works from certain IP addresses.',
    fix: 'Add Sōba’s IP (shown under the form) to the key, or remove the IP limit.',
  }
  const secret = { problem: 'The secret doesn’t match this key.', fix: 'Copy the secret again, all of it.' }
  if (venue === 'binance') {
    if (/-2014\b|format invalid/i.test(message))
      return { problem: 'That isn’t a Binance API key.', fix: 'Copy the API Key (not the Secret Key) again.' }
    if (/-2008\b|Invalid Api-Key ID/i.test(message))
      return { problem: 'Binance doesn’t recognise this key.', fix: UNKNOWN_FIX, unknown: 'sure' }
    if (/-1022\b|signature for this request/i.test(message)) return secret
    if (/-2015\b|Invalid API-key, IP, or permissions/i.test(message))
      return {
        problem: `Binance refused this key on ${network}.`,
        fix: demo
          ? 'Make the key in Binance Demo Trading, with Futures turned on. If it has an IP limit, add Sōba’s IP.'
          : 'Turn on Futures for the key, and if it has an IP limit, add Sōba’s IP.',
        unknown: 'maybe',
      }
  }
  if (venue === 'bybit') {
    if (/\b10003\b|API key is invalid|401 Unauthorized/i.test(message))
      return { problem: 'Bybit doesn’t recognise this key.', fix: UNKNOWN_FIX, unknown: 'sure' }
    if (/\b10004\b|error sign/i.test(message)) return secret
    if (/\b10010\b|unmatched ip/i.test(message)) return ip
    if (/\b10005\b|permission denied/i.test(message))
      return {
        problem: 'This key can’t trade.',
        fix: 'Edit it and allow Contract and Spot trading (read and write).',
      }
  }
  if (venue === 'okx') {
    if (OKX_UNKNOWN.test(message))
      return { problem: 'OKX doesn’t recognise this key.', fix: UNKNOWN_FIX, unknown: 'sure' }
    if (/\b50113\b|Invalid Sign/i.test(message)) return secret
    if (/\b50105\b|PASSPHRASE/i.test(message))
      return {
        problem: 'The passphrase doesn’t match.',
        fix: 'It’s the passphrase you typed when you made the key, not your OKX password. OKX can’t show it again; if it’s lost, make a new key.',
      }
    if (/\b50110\b|IP whitelist|invalid ip/i.test(message)) return ip
    // The key belongs to the other account type: detection tries it there.
    if (/\b50101\b|does not match current environment/i.test(message))
      return {
        problem: demo ? 'This is a real-account OKX key.' : 'This is a Demo Trading key.',
        fix: demo ? 'Make one under Demo Trading.' : 'Make one in your real account.',
        unknown: 'sure',
      }
  }
  if (venue === 'coinbase' && /\b401\b|unauthorized/i.test(message))
    return {
      problem: 'Coinbase didn’t accept this key.',
      fix: 'Paste the key name and private key exactly as downloaded, or paste the whole key file.',
    }
  return null
}

/**
 * Binance's own answer about a key (GET /sapi/v1/account/apiRestrictions).
 * Universal transfer only moves money between the account's own wallets, so
 * it is allowed; internal transfer (to sub-accounts), margin loans and
 * withdrawals are not.
 */
export function binancePolicy(r: Raw): Refusal | { spot: boolean; transfer: boolean } {
  if (r.enableWithdrawals)
    return { problem: 'This key can withdraw.', fix: 'Edit the key and turn off "Enable Withdrawals".' }
  if (r.enableInternalTransfer)
    return {
      problem: 'This key can send money to other accounts.',
      fix: 'Turn off "Permits Internal Transfer".',
    }
  if (r.enableMargin)
    return { problem: 'This key can borrow.', fix: 'Turn off "Enable Margin Loan, Repay & Transfer".' }
  if (!r.enableFutures) {
    // Binance only allows trading permissions on keys locked to an IP.
    return {
      problem: "This key can't trade futures.",
      fix: r.ipRestrict
        ? 'Edit restrictions and tick "Enable Futures".'
        : 'Choose "Restrict access to trusted IPs only", add Sōba’s IP, then tick "Enable Futures".',
    }
  }
  return { spot: Boolean(r.enableSpotAndMarginTrading), transfer: Boolean(r.permitsUniversalTransfer) }
}

async function checkBinance(exchange: Exchange, mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
  const call = (name: string) => (exchange as unknown as Record<string, Call>)[name]!.bind(exchange)
  let ipLocked: boolean | null = null
  let can = { spot: true, transfer: false }
  // Demo Trading has no /sapi endpoints, so permissions can only be read on Live.
  if (mode === 'live') {
    const r = await call('sapiGetAccountApiRestrictions')()
    const policy = binancePolicy(r)
    if ('problem' in policy) return refuse(policy.problem, policy.fix)
    can = policy
    ipLocked = Boolean(r.ipRestrict)
  }
  await exchange.fetchBalance()
  const dual = await call('fapiPrivateGetPositionSideDual')()
  const report: ReportLine[] =
    mode === 'live'
      ? [
          { label: 'Can trade futures', status: 'pass' },
          can.spot
            ? { label: 'Can trade spot', status: 'pass' }
            : {
                label: 'Spot trading off',
                status: 'info',
                detail: 'Tick "Enable Spot & Margin Trading" to swap',
              },
          { label: 'Cannot withdraw', status: 'pass' },
          can.transfer
            ? { label: 'Moves money only between your own Binance wallets', status: 'pass' }
            : { label: 'Cannot move money', status: 'pass' },
          ipLine(ipLocked, 'Binance deletes unlocked keys after 30 idle days'),
        ]
      : [
          { label: 'Demo key accepted', status: 'pass', detail: 'Futures balance read' },
          { label: 'Demo money only', status: 'pass' },
          { label: 'Permissions', status: 'info', detail: 'Binance Demo doesn’t report them' },
        ]
  return {
    ok: true,
    report,
    accountRef: maskKey(creds.apiKey),
    ipLocked,
    facts: {
      hedgeMode: dual.dualSidePosition === true || dual.dualSidePosition === 'true',
      spot: can.spot,
      transfer: can.transfer,
    },
  }
}

async function checkBybit(exchange: Exchange, mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
  const call = (name: string) => (exchange as unknown as Record<string, Call>)[name]!.bind(exchange)
  let info: Raw | null = null
  try {
    info = ((await call('privateGetV5UserQueryApi')()).result as Raw) ?? null
  } catch (error) {
    // Demo Trading may not serve this endpoint; a balance read still proves the key works.
    if (mode === 'live') throw error
  }
  let can = { spot: true, transfer: false }
  if (info) {
    const policy = bybitPolicy(info)
    if ('problem' in policy) return refuse(policy.problem, policy.fix)
    can = policy
  }
  await exchange.fetchBalance()
  const ips = (info?.ips as string[] | undefined) ?? []
  const locked = info ? ips.length > 0 && !ips.includes('*') : null
  const deadline = Number(info?.deadlineDay)
  const report: ReportLine[] = info
    ? [
        { label: 'Can trade contracts', status: 'pass' },
        can.spot
          ? { label: 'Can trade spot', status: 'pass' }
          : { label: 'Spot trading off', status: 'info', detail: 'Tick Spot Trade to swap' },
        { label: 'Cannot withdraw', status: 'pass' },
        can.transfer
          ? { label: 'Moves money only between your own Bybit accounts', status: 'pass' }
          : { label: 'Cannot move money', status: 'pass' },
        ipLine(
          mode === 'test' ? null : locked,
          Number.isFinite(deadline) && deadline > 0
            ? `Bybit expires it in ${deadline} days`
            : 'Bybit expires unlocked keys',
        ),
      ]
    : [
        { label: 'Demo key accepted', status: 'pass', detail: 'Balance read' },
        { label: 'Demo money only', status: 'pass' },
      ]
  return {
    ok: true,
    report,
    accountRef: info?.userID ? `UID ${info.userID}` : maskKey(creds.apiKey),
    ipLocked: locked,
    facts: {
      spot: can.spot,
      transfer: can.transfer,
      ...(Date.parse(String(info?.expiredAt)) > Date.UTC(2000, 0, 1)
        ? { keyExpiresAt: Date.parse(String(info?.expiredAt)) }
        : {}),
    },
  }
}

/** Bybit groups that move money off the account, or spend it elsewhere: never allowed. */
const BYBIT_REFUSED: Record<string, string> = {
  FiatP2P: 'P2P trading',
  FiatBitPay: 'Bybit Pay',
  BitCard: 'the Bybit Card',
  FiatConvertBroker: 'fiat conversion',
}

/**
 * Bybit's own answer about a key (GET /v5/user/query-api). Of the Assets
 * (Wallet) permissions only AccountTransfer is allowed: it moves money between
 * the same user's accounts. Spot, Convert (Exchange) and Earn are fine.
 */
export function bybitPolicy(info: Raw): Refusal | { spot: boolean; transfer: boolean } {
  const permissions = (info.permissions as Record<string, string[]> | undefined) ?? {}
  const wallet = permissions.Wallet ?? []
  if (wallet.includes('Withdraw'))
    return { problem: 'This key can withdraw.', fix: 'Edit the key and untick "Withdrawal" under Assets.' }
  if (wallet.some((p) => p !== 'AccountTransfer'))
    return {
      problem: 'This key can send money to other accounts.',
      fix: 'Under Assets, keep only "Account Transfer" ticked (or none).',
    }
  for (const [group, name] of Object.entries(BYBIT_REFUSED)) {
    if ((permissions[group] ?? []).length > 0)
      return { problem: `This key can use ${name}.`, fix: `Edit the key and untick ${name}.` }
  }
  if (String(info.readOnly) === '1')
    return {
      problem: 'This key is read-only.',
      fix: 'Choose "Read-Write" so Sōba can place the orders you confirm.',
    }
  const contract = permissions.ContractTrade ?? []
  const derivatives = permissions.Derivatives ?? []
  if (contract.length === 0 && derivatives.length === 0)
    return {
      problem: "This key can't trade contracts.",
      fix: 'Under Unified Trading, tick Orders and Positions.',
    }
  return { spot: (permissions.Spot ?? []).length > 0, transfer: wallet.includes('AccountTransfer') }
}

async function checkOkxAnyRegion(mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
  let lastError: unknown = null
  for (const region of OKX_REGIONS) {
    const exchange = await userClient('okx', mode, creds, region)
    try {
      const check = await checkOkx(exchange, mode)
      return { ...check, facts: { ...check.facts, okxRegion: region } }
    } catch (error) {
      // A key from another region's site is "unknown" here (OKX says 50119, which CCXT
      // doesn't map to an auth error): try the next host.
      if (!(error instanceof AuthenticationError) && !OKX_UNKNOWN.test(String((error as Error)?.message)))
        throw error
      lastError = error
    } finally {
      void exchange.close()
    }
  }
  throw lastError
}

async function checkOkx(exchange: Exchange, mode: Mode): Promise<KeyCheck> {
  const call = (name: string) => (exchange as unknown as Record<string, Call>)[name]!.bind(exchange)
  const config = ((await call('privateGetAccountConfig')()).data as Raw[] | undefined)?.[0] ?? {}
  const accountRef = config.uid ? `UID ${config.uid}` : 'OKX account'
  const policy = okxPolicy(config)
  if ('problem' in policy) return refuse(policy.problem, policy.fix, accountRef)
  await exchange.fetchBalance()
  const locked = mode === 'test' ? null : Boolean(config.ip)
  return {
    ok: true,
    report: [
      { label: 'Read and Trade', status: 'pass' },
      { label: 'Cannot withdraw', status: 'pass' },
      { label: 'Account can hold perpetuals', status: 'pass' },
      mode === 'test'
        ? { label: 'Demo key', status: 'pass', detail: 'Demo keys never expire' }
        : ipLine(locked, 'OKX deletes unlocked trading keys after 14 idle days'),
    ],
    accountRef,
    ipLocked: locked,
    facts: {
      hedgeMode: config.posMode === 'long_short_mode',
      spot: true,
      transfer: policy.transfer,
      lastPrivateUseAt: Date.now(),
    },
  }
}

/**
 * OKX's own answer about a key (GET /api/v5/account/config, `perm`). Trade and
 * Transfer (between the user's own funding and trading accounts) are allowed;
 * withdrawals and loans are not.
 */
export function okxPolicy(config: Raw): Refusal | { transfer: boolean } {
  const perm = String(config.perm ?? '')
  if (perm.includes('withdraw'))
    return { problem: 'This key can withdraw.', fix: 'Make a new key with only Read and Trade ticked.' }
  if (perm.includes('loan')) return { problem: 'This key can borrow.', fix: 'Edit the key and untick Loan.' }
  if (!perm.includes('trade'))
    return { problem: "This key can't trade.", fix: 'Make a key with Read and Trade ticked.' }
  // Account level 1 is "Spot mode", which can't hold perpetual swaps.
  if (String(config.acctLv) === '1')
    return {
      problem: 'Your OKX account is in Spot mode, which has no perpetuals.',
      fix: 'Switch the account mode to Futures (or higher) in OKX settings.',
    }
  return { transfer: perm.includes('transfer') }
}

async function checkCoinbase(exchange: Exchange, creds: CexCredentials): Promise<KeyCheck> {
  const call = (name: string) => (exchange as unknown as Record<string, Call>)[name]!.bind(exchange)
  const p = await call('v3PrivateGetBrokerageKeyPermissions')()
  const policy = coinbasePolicy(p)
  if ('problem' in policy) return refuse(policy.problem, policy.fix)
  return {
    ok: true,
    report: [
      policy.trade ? { label: 'Can trade spot', status: 'pass' } : { label: 'View only', status: 'pass' },
      { label: 'Cannot transfer', status: 'pass' },
      { label: 'Testnet', status: 'info', detail: 'Coinbase has no test account, so this is Mainnet' },
    ],
    accountRef: maskKey(creds.apiKey),
    ipLocked: null,
    facts: {
      portfolioUuid: typeof p.portfolio_uuid === 'string' ? p.portfolio_uuid : undefined,
      spot: policy.trade,
    },
  }
}

/**
 * Coinbase's own answer about a key (GET /api/v3/brokerage/key_permissions).
 * View and Trade are allowed; Transfer ("send and receive funds, on and off
 * platform") never is.
 */
export function coinbasePolicy(p: Raw): Refusal | { trade: boolean } {
  if (p.can_transfer)
    return { problem: 'This key can move funds.', fix: 'Make a key with View (and Trade) only.' }
  if (!p.can_view)
    return { problem: "This key can't view your portfolio.", fix: 'Tick View when creating the key.' }
  return { trade: Boolean(p.can_trade) }
}

/**
 * Which account type a key belongs to, from which host accepts it
 * (`11-connect-exchanges.md` §6.2): the type the user picked is tried first, the
 * other only when the first host doesn't know the key. A key known on a host
 * but refused there (no futures, IP limit) keeps that host's reason.
 */
export function chooseDetected(
  picked: Mode,
  first: KeyCheck,
  second: KeyCheck | null,
): { check: KeyCheck; mode: Mode; switched: boolean } {
  const other: Mode = picked === 'live' ? 'test' : 'live'
  if (first.ok || !first.unknown || !second) return { check: first, mode: picked, switched: false }
  if (second.ok || !second.unknown) return { check: second, mode: other, switched: true }
  // Neither host knows it for sure: a "maybe" (an IP or permission limit) says more than "unknown".
  if (first.unknown === 'maybe') return { check: first, mode: picked, switched: false }
  if (second.unknown === 'maybe') return { check: second, mode: other, switched: true }
  return { check: first, mode: picked, switched: false }
}

/** Checks the key on the picked account type, then the other one when it's unknown there. */
export async function detectKey(
  venue: CexVenue,
  picked: Mode,
  creds: CexCredentials,
  hasPractice: boolean,
): Promise<{ check: KeyCheck; mode: Mode; switched: boolean }> {
  const first = await checkKey(venue, picked, creds)
  const canSwitch = venue !== 'coinbase' && (picked === 'test' || hasPractice)
  const second =
    !first.ok && first.unknown && canSwitch
      ? await checkKey(venue, picked === 'live' ? 'test' : 'live', creds)
      : null
  return chooseDetected(picked, first, second)
}
