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
 * The rule is simple: Sōba only ever holds keys that can trade (or, for
 * Coinbase, only view). A key that can withdraw or move funds is refused.
 */
/** One line of the safety receipt: something the exchange itself reported about the key. */
export interface ReportLine {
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

const refuse = (problem: string, fix: string, accountRef = ''): KeyCheck => ({
  ok: false,
  report: [],
  problem,
  fix,
  accountRef,
  ipLocked: null,
  facts: {},
})

export async function checkKey(venue: CexVenue, mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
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
    if (error instanceof AuthenticationError || error instanceof PermissionDenied) {
      return refuse(
        "The exchange didn't accept this key.",
        venue === 'coinbase'
          ? 'Paste the key name and private key exactly as downloaded, or paste the whole key file.'
          : mode === 'test'
            ? 'Make sure it is a Demo Trading key and was copied in full.'
            : 'Make sure it is a live key (not Demo) and was copied in full.',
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

async function checkBinance(exchange: Exchange, mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
  const call = (name: string) => (exchange as unknown as Record<string, Call>)[name]!.bind(exchange)
  let ipLocked: boolean | null = null
  // Demo Trading has no /sapi endpoints, so permissions can only be read on Live.
  if (mode === 'live') {
    const r = await call('sapiGetAccountApiRestrictions')()
    if (r.enableWithdrawals) {
      return refuse('This key can withdraw.', 'Edit the key and turn off "Enable Withdrawals".')
    }
    if (r.enableInternalTransfer || r.permitsUniversalTransfer || r.enableMargin) {
      return refuse(
        'This key can move funds.',
        'Turn off "Permits Universal Transfer" and "Enable Margin Loan, Repay & Transfer".',
      )
    }
    if (!r.enableFutures) {
      // Binance only allows trading permissions on keys locked to an IP.
      return refuse(
        "This key can't trade futures.",
        r.ipRestrict
          ? 'Edit restrictions and tick "Enable Futures".'
          : 'Choose "Restrict access to trusted IPs only", add Sōba’s IP, then tick "Enable Futures".',
      )
    }
    ipLocked = Boolean(r.ipRestrict)
  }
  await exchange.fetchBalance()
  const dual = await call('fapiPrivateGetPositionSideDual')()
  const report: ReportLine[] =
    mode === 'live'
      ? [
          { label: 'Can trade futures', status: 'pass' },
          { label: 'Cannot withdraw', status: 'pass' },
          { label: 'Cannot move funds', status: 'pass' },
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
    facts: { hedgeMode: dual.dualSidePosition === true || dual.dualSidePosition === 'true' },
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
  if (info) {
    const permissions = (info.permissions as Record<string, string[]> | undefined) ?? {}
    const wallet = permissions.Wallet ?? []
    if (wallet.includes('Withdraw')) {
      return refuse('This key can withdraw.', 'Edit the key and untick "Withdrawal" under Assets.')
    }
    if (wallet.length > 0) {
      return refuse('This key can move funds.', 'Untick every Assets permission (transfers too).')
    }
    if (String(info.readOnly) === '1') {
      return refuse('This key is read-only.', 'Choose "Read-Write" so Sōba can place the orders you confirm.')
    }
    const contract = permissions.ContractTrade ?? []
    const derivatives = permissions.Derivatives ?? []
    if (contract.length === 0 && derivatives.length === 0) {
      return refuse("This key can't trade contracts.", 'Under Unified Trading, tick Orders and Positions.')
    }
  }
  await exchange.fetchBalance()
  const ips = (info?.ips as string[] | undefined) ?? []
  const locked = info ? ips.length > 0 && !ips.includes('*') : null
  const deadline = Number(info?.deadlineDay)
  const report: ReportLine[] = info
    ? [
        { label: 'Read-Write, contracts only', status: 'pass' },
        { label: 'Cannot withdraw', status: 'pass' },
        { label: 'Cannot transfer', status: 'pass' },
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
    facts: {},
  }
}

async function checkOkxAnyRegion(mode: Mode, creds: CexCredentials): Promise<KeyCheck> {
  let lastError: unknown = null
  for (const region of OKX_REGIONS) {
    const exchange = await userClient('okx', mode, creds, region)
    try {
      const check = await checkOkx(exchange, mode)
      return { ...check, facts: { ...check.facts, okxRegion: region } }
    } catch (error) {
      // A key from another region's site is "unknown" here; try the next host.
      if (!(error instanceof AuthenticationError)) throw error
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
  const perm = String(config.perm ?? '')
  const accountRef = config.uid ? `UID ${config.uid}` : 'OKX account'
  if (perm.includes('withdraw')) {
    return refuse('This key can withdraw.', 'Make a new key with only Read and Trade ticked.', accountRef)
  }
  if (!perm.includes('trade'))
    return refuse("This key can't trade.", 'Make a key with Read and Trade ticked.', accountRef)
  // Account level 1 is "Spot mode", which can't hold perpetual swaps.
  if (String(config.acctLv) === '1') {
    return refuse(
      'Your OKX account is in Spot mode, which has no perpetuals.',
      'Switch the account mode to Futures (or higher) in OKX settings.',
      accountRef,
    )
  }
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
    facts: { hedgeMode: config.posMode === 'long_short_mode' },
  }
}

async function checkCoinbase(exchange: Exchange, creds: CexCredentials): Promise<KeyCheck> {
  const call = (name: string) => (exchange as unknown as Record<string, Call>)[name]!.bind(exchange)
  const p = await call('v3PrivateGetBrokerageKeyPermissions')()
  if (p.can_transfer) return refuse('This key can move funds.', 'Make a key with only View ticked.')
  if (p.can_trade)
    return refuse('This key can trade.', 'Sōba only reads Coinbase. Make a key with only View ticked.')
  if (!p.can_view) return refuse("This key can't view your portfolio.", 'Tick View when creating the key.')
  return {
    ok: true,
    report: [
      { label: 'View only', status: 'pass' },
      { label: 'Cannot trade', status: 'pass' },
      { label: 'Cannot transfer', status: 'pass' },
    ],
    accountRef: maskKey(creds.apiKey),
    ipLocked: null,
    facts: { portfolioUuid: typeof p.portfolio_uuid === 'string' ? p.portfolio_uuid : undefined },
  }
}
