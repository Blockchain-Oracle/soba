import { SessionKeyKnownScope } from '@polymarket/client'
import { ModeSchema, supportsNetwork, VENUES } from '@soba/core'
import { Hono } from 'hono'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { z } from 'zod'
import { armedCalls } from '../calls/repo'
import { refreshStatus } from '../calls/status'
import {
  activatePendingHyperliquid,
  createConnection,
  dropPending,
  dropStalePending,
  getConnection,
  listActivity,
  listConnections,
  liveConnections,
  logActivity,
  mergeConnectionMeta,
  revokeConnection,
  setConnectionSecret,
  vacateSlot,
} from '../connections/repo'
import { liveFor } from '../live/user-live'
import { rateLimiter } from '../net/client-ip'
import { egressIps } from '../net/egress'
import { getViewMode, setViewMode } from '../settings'
import { readSecret, storeSecret } from '../vault'
import type { CexCredentials, CexVenue } from '../venues/cex/exchange'
import { checkKey } from '../venues/cex/keys'
import { info } from '../venues/hyperliquid/clients'
import { polymarketDeposit } from '../venues/polymarket/bridge'
import { fetchOpenPositions, findAccount, toPrediction } from '../venues/polymarket/data'
import { tradingAvailability } from '../venues/polymarket/region'
import {
  builderCredentials,
  builderHeaders,
  forgetSessionClient,
  isBuilderSignable,
  sessionKeyStatus,
} from '../venues/polymarket/trading'
import { caip, walletChains } from '../wallets/evm/chains'
import { walletHistory } from '../wallets/history'
import type { AuthedEnv } from './middleware'

/** Hyperliquid agent names are at most 16 characters; the expiry suffix is separate. */
const AGENT_NAME = 'soba'
const AGENT_VALID_DAYS = 180

const AddressSchema = z.string().regex(/^0x[a-fA-F0-9]{40}$/)

const ExchangeKeySchema = z.object({
  venue: z.enum(['binance', 'bybit', 'okx', 'coinbase']),
  mode: ModeSchema,
  apiKey: z.string().trim().min(8).max(600),
  secret: z.string().trim().min(8).max(4000),
  passphrase: z.string().trim().max(200).optional(),
})

const HL_FAUCET = 'https://app.hyperliquid-testnet.xyz/drip'
const HL_DEPOSIT = 'https://app.hyperliquid.xyz/trade'

/**
 * Why this wallet can't approve Sōba on Hyperliquid yet, in plain words with
 * the one place that fixes it, or null when it can. Hyperliquid's `userRole`
 * says "missing" for an address it has never seen. Practice money comes from
 * the Testnet faucet, which pays only wallets that have deposited on mainnet
 * (or a tester can send some).
 */
async function hyperliquidBlocker(
  user: `0x${string}`,
  mode: 'live' | 'test',
): Promise<{ error: string; code: string; help: { label: string; url: string } } | null> {
  const roleOn = async (m: 'live' | 'test') =>
    (await info[m].userRole({ user }).catch(() => ({ role: 'unknown' }))).role
  const here = await roleOn(mode)
  if (here === 'agent' || here === 'vault') {
    return {
      code: 'hl_not_main_wallet',
      error: `This address is a Hyperliquid ${here}, not a wallet. Connect the wallet you trade with.`,
      help: { label: 'Open Hyperliquid', url: mode === 'test' ? HL_FAUCET : HL_DEPOSIT },
    }
  }
  if (here !== 'missing') return null
  if (mode === 'live') {
    return {
      code: 'hl_no_account',
      error:
        'This wallet hasn’t used Hyperliquid yet. Deposit USDC on Hyperliquid from it first (5 USDC minimum), then connect.',
      help: { label: 'Deposit on Hyperliquid', url: HL_DEPOSIT },
    }
  }
  if ((await roleOn('live')) === 'missing') {
    return {
      code: 'hl_no_mainnet',
      error:
        'This wallet has no Hyperliquid Testnet account yet. Testnet money comes from Hyperliquid’s faucet, which only pays wallets that have made one real deposit on Hyperliquid (5 USDC is enough). Deposit once, claim the faucet, then connect.',
      help: { label: 'Deposit on Hyperliquid', url: HL_DEPOSIT },
    }
  }
  return {
    code: 'hl_no_testnet_funds',
    error: 'Claim your Testnet USDC from Hyperliquid’s faucet first, then connect.',
    help: { label: 'Open the faucet', url: HL_FAUCET },
  }
}

export const connections = new Hono<AuthedEnv>()

connections.get('/', async (c) => {
  const userId = c.get('userId')
  await dropStalePending(userId)
  const rows = await listConnections(userId)
  return c.json({
    connections: rows.map((row) => ({
      id: row.id,
      venue: row.venue,
      mode: row.mode,
      status: row.status,
      accountRef: row.accountRef,
      label: row.label,
      lastError: row.lastError,
      meta: publicMeta(row.meta),
      createdAt: row.createdAt,
    })),
  })
})

/**
 * Step 1 of linking Hyperliquid: we create a fresh agent key (kept encrypted
 * in the vault) and return its public address. The browser then asks the
 * user's wallet to approve that agent on Hyperliquid (step 2 happens there).
 */
connections.post('/hyperliquid/prepare', async (c) => {
  const userId = c.get('userId')
  const body = z.object({ mode: ModeSchema, address: AddressSchema }).safeParse(await c.req.json())
  if (!body.success) return c.json({ error: 'Send a mode and a wallet address.' }, 400)

  // Hyperliquid refuses an approval from a wallet it has never seen, so check
  // first: no key is made and no signature asked for a wallet that can't finish.
  const blocker = await hyperliquidBlocker(body.data.address as `0x${string}`, body.data.mode)
  if (blocker) return c.json(blocker, 409)

  await dropPending(userId, 'hyperliquid', body.data.mode)
  const privateKey = generatePrivateKey()
  const agentAddress = privateKeyToAccount(privateKey).address
  const secretId = await storeSecret(userId, privateKey)
  const validUntil = Date.now() + AGENT_VALID_DAYS * 24 * 60 * 60 * 1000
  const row = await createConnection({
    userId,
    venue: 'hyperliquid',
    mode: body.data.mode,
    accountRef: body.data.address.toLowerCase(),
    secretId,
    meta: { agentAddress, agentName: AGENT_NAME, validUntil },
  })
  return c.json({
    connectionId: row.id,
    agentAddress,
    agentName: `${AGENT_NAME} valid_until ${validUntil}`,
    isTestnet: body.data.mode === 'test',
  })
})

/** Step 3: confirm on Hyperliquid itself that the wallet really approved our agent. */
connections.post('/:id/hyperliquid/activate', async (c) => {
  const userId = c.get('userId')
  const row = await getConnection(userId, c.req.param('id'))
  if (row?.venue !== 'hyperliquid' || row.status !== 'pending' || !row.secretId)
    return c.json({ error: 'Pending approval not found.' }, 404)
  const agentAddress = String(row.meta.agentAddress ?? '').toLowerCase()
  const agents = await info[row.mode].extraAgents({ user: row.accountRef as `0x${string}` })
  const approved = agents.find((a) => a.address.toLowerCase() === agentAddress)
  if (!approved) {
    return c.json({ error: "Hyperliquid doesn't show the approval yet. Try again in a few seconds." }, 409)
  }
  const activated = await activatePendingHyperliquid(row, {
    address: agentAddress,
    checkedAt: Date.now(),
    present: true,
    validUntil: approved.validUntil,
  })
  if (!activated) return c.json({ error: 'This approval changed. Start again.' }, 409)
  await logActivity({
    userId,
    connectionId: row.id,
    venue: 'hyperliquid',
    mode: row.mode,
    kind: 'connect',
    status: 'done',
    summary: `Connected ${VENUES.hyperliquid.name} ${row.mode === 'test' ? 'Testnet' : 'Mainnet'}`,
  })
  await connected(userId, row.mode)
  return c.json({ ok: true })
})

/**
 * Polymarket, step 1: what does this address hold? A signing wallet resolves to
 * its Polymarket account (proxy, Safe or Deposit Wallet); an account address
 * is used as is. Nothing is saved.
 */
connections.post('/polymarket/lookup', async (c) => {
  const body = z.object({ address: AddressSchema, mode: ModeSchema }).safeParse(await c.req.json())
  if (!body.success) return c.json({ error: 'Choose Real or Practice and send a wallet address.' }, 400)
  if (!supportsNetwork('polymarket', body.data.mode))
    return c.json({ error: 'Polymarket has no Practice account', condition: 'practice-none' }, 400)
  const address = body.data.address.toLowerCase()
  try {
    const account = (await findAccount(address)) ?? address
    const rows = await fetchOpenPositions(account)
    const holdings = rows.map((row) => toPrediction(row, { connectionId: 'preview', mode: 'live' }))
    return c.json({
      account,
      source: account === address ? 'direct' : 'proxy',
      holdings: holdings.length,
      valueUsd: holdings.reduce((sum, p) => sum + p.valueUsd, 0),
      pnlUsd: holdings.reduce((sum, p) => sum + p.pnlUsd, 0),
      top: holdings
        .slice(0, 3)
        .map((p) => ({ title: p.title, outcome: p.outcome, price: p.price, valueUsd: p.valueUsd })),
      trading: await tradingAvailability(),
    })
  } catch {
    return c.json({ error: 'Polymarket isn’t answering right now. Try again in a moment.' }, 502)
  }
})

/** Polymarket, step 2: save it. Read-only: no key, no approval, nothing that can move funds. */
connections.post('/polymarket', async (c) => {
  const userId = c.get('userId')
  const body = z
    .object({ mode: ModeSchema, address: AddressSchema, account: AddressSchema })
    .safeParse(await c.req.json())
  if (!body.success)
    return c.json({ error: 'Send a mode, your wallet address and the Polymarket account.' }, 400)
  const { mode } = body.data
  if (!supportsNetwork('polymarket', mode))
    return c.json({ error: 'Polymarket has no Practice account', condition: 'practice-none' }, 400)
  const account = body.data.account.toLowerCase()
  const existing = (await listConnections(userId)).find(
    (row) =>
      row.venue === 'polymarket' &&
      row.mode === mode &&
      row.accountRef === account &&
      row.status === 'active',
  )
  if (existing) return c.json({ ok: true, connectionId: existing.id })
  await vacateSlot(userId, 'polymarket', mode)
  const row = await createConnection({
    userId,
    venue: 'polymarket',
    mode,
    accountRef: account,
    secretId: null,
    status: 'active',
    meta: { signer: body.data.address.toLowerCase() },
  })
  await logActivity({
    userId,
    connectionId: row.id,
    venue: 'polymarket',
    mode,
    kind: 'connect',
    status: 'done',
    summary: `Connected ${VENUES.polymarket.name} ${mode === 'test' ? 'Testnet' : 'Mainnet'}`,
  })
  await connected(userId, mode)
  return c.json({ ok: true, connectionId: row.id })
})

/**
 * Polymarket trading, step 1: Sōba makes a session key (kept encrypted) and
 * returns only its address. The account owner authorises it from their wallet
 * in the browser; it can trade, never withdraw, and expires in 180 days.
 */
connections.post('/:id/polymarket/session', async (c) => {
  const userId = c.get('userId')
  const row = await getConnection(userId, c.req.param('id'))
  if (row && !supportsNetwork(row.venue, row.mode))
    return c.json({ error: 'Polymarket has no Practice account', condition: 'practice-none' }, 400)
  if (row?.venue !== 'polymarket' || row.status !== 'active')
    return c.json({ error: 'Connection not found.' }, 404)
  if (row.mode !== 'live') return c.json({ error: 'Test connections are read-only.' }, 400)
  const availability = await tradingAvailability()
  if (!availability.allowed) return c.json({ error: availability.reason }, 409)
  const sessionKey = generatePrivateKey()
  const sessionAddress = privateKeyToAccount(sessionKey).address
  const secretId = await storeSecret(userId, sessionKey)
  await setConnectionSecret(row, secretId, { sessionAddress, sessionStatus: 'pending' })
  return c.json({ sessionAddress, account: row.accountRef })
})

/** Step 2: check on Polymarket itself that the owner authorised our session key. */
connections.post('/:id/polymarket/session/activate', async (c) => {
  const userId = c.get('userId')
  const row = await getConnection(userId, c.req.param('id'))
  const sessionAddress = typeof row?.meta.sessionAddress === 'string' ? row.meta.sessionAddress : null
  if (row && !supportsNetwork(row.venue, row.mode))
    return c.json({ error: 'Polymarket has no Practice account', condition: 'practice-none' }, 400)
  if (row?.venue !== 'polymarket' || !row.secretId || !sessionAddress) {
    return c.json({ error: 'Start again: there is no session key waiting.' }, 404)
  }
  const sessionKey = await readSecret(userId, row.secretId)
  const status = await sessionKeyStatus(row.accountRef, sessionKey, sessionAddress).catch(() => ({
    active: false,
  }))
  if (!status.active || !('scopes' in status) || !status.scopes?.includes(SessionKeyKnownScope.CLOB)) {
    return c.json({ error: "Polymarket doesn't show the approval yet. Try again in a few seconds." }, 409)
  }
  await setConnectionSecret(row, row.secretId, {
    sessionStatus: 'active',
    validUntil: 'validUntil' in status ? status.validUntil : null,
  })
  forgetSessionClient(row.id)
  await logActivity({
    userId,
    connectionId: row.id,
    venue: 'polymarket',
    mode: row.mode,
    kind: 'connect',
    status: 'done',
    summary: 'Turned on Polymarket trading',
  })
  await liveFor(userId).connectionsChanged()
  return c.json({ ok: true })
})

/**
 * Trading off: Sōba deletes its copy of the session key. The browser revokes it
 * on Polymarket first (only the owner's wallet can), so it is dead both ways.
 */
connections.post('/:id/polymarket/session/forget', async (c) => {
  const userId = c.get('userId')
  const row = await getConnection(userId, c.req.param('id'))
  if (row && !supportsNetwork(row.venue, row.mode))
    return c.json({ error: 'Polymarket has no Practice account', condition: 'practice-none' }, 400)
  if (row?.venue !== 'polymarket') return c.json({ error: 'Connection not found.' }, 404)
  await setConnectionSecret(row, null, { sessionStatus: 'off', sessionAddress: null, validUntil: null })
  forgetSessionClient(row.id)
  await logActivity({
    userId,
    connectionId: row.id,
    venue: 'polymarket',
    mode: row.mode,
    kind: 'disconnect',
    status: 'done',
    summary: 'Turned off Polymarket trading',
  })
  await liveFor(userId).connectionsChanged()
  return c.json({ ok: true })
})

const BUILDER_SIGN_LIMIT = 20
const BUILDER_SIGN_WINDOW_MS = 10 * 60 * 1000
const builderSignUse = new Map<string, number[]>()

/**
 * Remote builder signing for the Polymarket SDK in the browser: it sends the
 * Relayer request it is about to make; Sōba returns the builder headers. The
 * secret never leaves the server, and only the calls above are signed.
 */
connections.post('/polymarket/builder-sign', async (c) => {
  const userId = c.get('userId')
  const creds = builderCredentials()
  if (!creds) return c.json({ error: 'Polymarket trading isn’t set up on this server.' }, 503)
  const body = z
    .object({ method: z.string(), path: z.string(), body: z.string().optional() })
    .safeParse(await c.req.json())
  if (!body.success) return c.json({ error: 'Bad signing request.' }, 400)
  const { method, path } = body.data
  if (!isBuilderSignable(method, path)) {
    return c.json({ error: 'Sōba doesn’t sign that request.' }, 403)
  }
  const now = Date.now()
  const recent = (builderSignUse.get(userId) ?? []).filter((t) => now - t < BUILDER_SIGN_WINDOW_MS)
  if (recent.length >= BUILDER_SIGN_LIMIT)
    return c.json({ error: 'Too many requests. Wait a few minutes.' }, 429)
  builderSignUse.set(userId, [...recent, now])
  return c.json(await builderHeaders(creds, method, path, body.data.body, now))
})

/** The IP address(es) users lock their exchange keys to. */
connections.get('/egress', async (c) => c.json({ ips: await egressIps() }))

/**
 * Connect an exchange with an API key. The exchange itself is asked what the
 * key can do; keys that can withdraw or move funds are refused and never stored.
 */
connections.post('/exchange', async (c) => {
  const userId = c.get('userId')
  const parsed = ExchangeKeySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Paste the API key and secret.' }, 400)
  const { venue, mode } = parsed.data
  if (venue === 'okx' && !parsed.data.passphrase) {
    return c.json({ error: 'OKX keys also need the passphrase you set when creating the key.' }, 400)
  }
  if (!VENUES[venue][mode === 'live' ? 'live' : 'test'].available) {
    return c.json({ error: `${VENUES[venue].name} has no Test mode. Choose Live.` }, 400)
  }
  const creds = normalizeCredentials(venue, parsed.data)
  const check = await checkKey(venue, mode, creds)
  if (!check.ok) return c.json({ error: check.problem, fix: check.fix }, 422)

  // One login per app and mode: connecting again replaces the old key.
  await vacateSlot(userId, venue, mode)

  const secretId = await storeSecret(userId, JSON.stringify(creds))
  const row = await createConnection({
    userId,
    venue,
    mode,
    accountRef: check.accountRef,
    secretId,
    status: 'active',
    meta: { ipLocked: check.ipLocked, ...check.facts },
  })
  await logActivity({
    userId,
    connectionId: row.id,
    venue,
    mode,
    kind: 'connect',
    status: 'done',
    summary: `Connected ${VENUES[venue].name} ${mode === 'test' ? 'Testnet' : 'Mainnet'}`,
  })
  await connected(userId, mode)
  return c.json({
    ok: true,
    connectionId: row.id,
    ipLocked: check.ipLocked,
    accountRef: check.accountRef,
    report: check.report,
  })
})

/** Disconnect: our copy of the key is destroyed immediately, so Sōba can never act again. */
connections.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const row = await getConnection(userId, c.req.param('id'))
  if (!row) return c.json({ error: 'Connection not found.' }, 404)
  await revokeConnection(row)
  await logActivity({
    userId,
    connectionId: row.id,
    venue: row.venue,
    mode: row.mode,
    kind: 'disconnect',
    status: 'done',
    summary: `Disconnected ${VENUES[row.venue].name} ${row.mode === 'test' ? 'Testnet' : 'Mainnet'}`,
  })
  await liveFor(userId).connectionsChanged()
  return c.json({ ok: true })
})

/**
 * Pause or resume trading on one login. Paused, it still shows its numbers but
 * offers no actions anywhere (lens, voice, website), and any order is refused.
 */
connections.put('/:id/trading', async (c) => {
  const userId = c.get('userId')
  const body = z.object({ on: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Send on: true or false.' }, 400)
  const row = await getConnection(userId, c.req.param('id'))
  if (!row || row.status === 'revoked' || row.status === 'pending')
    return c.json({ error: 'Connection not found.' }, 404)
  await mergeConnectionMeta(row.id, { tradingPaused: !body.data.on })
  await logActivity({
    userId,
    connectionId: row.id,
    venue: row.venue,
    mode: row.mode,
    kind: 'trading',
    status: 'done',
    summary: `${body.data.on ? 'Resumed' : 'Paused'} trading on ${VENUES[row.venue].name}`,
  })
  await liveFor(userId).connectionsChanged()
  void armedCalls(userId)
    .then((rows) => Promise.allSettled(rows.map(refreshStatus)))
    .catch(() => {})
  return c.json({ ok: true, tradingPaused: !body.data.on })
})

/** Networks a deposit address can be asked for (CCXT's shared names). */
const DEPOSIT_NETWORKS = ['TRC20', 'ERC20', 'ARB', 'SOL', 'BEP20'] as const
const DepositQuery = z.object({
  coin: z.string().regex(/^[A-Z0-9]{2,10}$/, 'Unknown coin'),
  network: z.enum(DEPOSIT_NETWORKS).optional(),
})
const depositReads = rateLimiter(20, 60_000)

/** The exchange's deposit address for this account (read with the trade-only key; nothing moves). */
connections.get('/:id/deposit', async (c) => {
  const userId = c.get('userId')
  if (!depositReads(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const query = DepositQuery.safeParse({
    coin: c.req.query('coin') ?? 'USDT',
    network: c.req.query('network'),
  })
  if (!query.success) return c.json({ error: query.error.issues[0]?.message ?? 'Check the coin.' }, 400)
  const row = await getConnection(userId, c.req.param('id'))
  if (!row || row.status === 'revoked' || row.status === 'pending')
    return c.json({ error: 'Connection not found.' }, 404)
  const found = await liveFor(userId).depositAddress(row.id, query.data.coin, query.data.network)
  return 'error' in found ? c.json(found, 422) : c.json(found)
})

const refreshes = rateLimiter(30, 60_000)

/** Read one login again now (the website just claimed or moved something there). */
connections.post('/:id/refresh', async (c) => {
  const userId = c.get('userId')
  if (!refreshes(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const row = await getConnection(userId, c.req.param('id'))
  if (!row || row.status === 'revoked') return c.json({ error: 'Connection not found.' }, 404)
  return c.json({ ok: await liveFor(userId).refreshConnection(row.id) })
})

/**
 * Where to send money to fund a Polymarket wallet: its own Bridge addresses
 * (Polymarket swaps what arrives to pUSD). Live only; nothing moves from here.
 */
connections.get('/:id/polymarket/deposit', async (c) => {
  const userId = c.get('userId')
  if (!depositReads(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const row = await getConnection(userId, c.req.param('id'))
  if (row && !supportsNetwork(row.venue, row.mode))
    return c.json({ error: 'Polymarket has no Practice account', condition: 'practice-none' }, 400)
  if (row?.venue !== 'polymarket' || row.status === 'revoked')
    return c.json({ error: 'Connection not found.' }, 404)
  if (row.mode !== 'live') return c.json({ error: 'Polymarket has no Testnet money.' }, 422)
  try {
    return c.json(await polymarketDeposit(row.accountRef))
  } catch (error) {
    return c.json(
      { error: error instanceof Error ? error.message : 'Polymarket’s bridge isn’t answering.' },
      502,
    )
  }
})

export const activityRoutes = new Hono<AuthedEnv>()

const ACTIVITY_PAGE = 30

/** Activity a page at a time (`before` = the last item's time), optionally only trades or connections. */
const walletReads = rateLimiter(30, 60_000)

/**
 * The user's wallets' on-chain transactions in one mode (plan R4-5), newest
 * first, for Activity to show beside Sōba's own records. Each wallet's read
 * is cached on the server; a wallet whose source fails is left out.
 */
activityRoutes.get('/wallets', async (c) => {
  const userId = c.get('userId')
  if (!walletReads(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const mode = ModeSchema.safeParse(c.req.query('mode') ?? (await getViewMode(userId)))
  if (!mode.success) return c.json({ error: 'Pick Mainnet or Testnet.' }, 400)
  const wallets = (await liveConnections(userId)).filter(
    (w) => VENUES[w.venue].kind === 'wallet' && w.mode === mode.data && w.status !== 'revoked',
  )
  const lists = await Promise.all(
    wallets.map((w) => {
      const allowed = Array.isArray(w.meta.chains) ? (w.meta.chains as string[]) : null
      const testnets = walletChains('test')
        .filter((chain) => !allowed || allowed.includes(caip(chain)))
        .map((chain) => chain.key)
      return walletHistory({ id: w.id, venue: w.venue, mode: w.mode, address: w.accountRef }, testnets).catch(
        () => [],
      )
    }),
  )
  return c.json({ txs: lists.flat().sort((a, b) => b.at - a.at) })
})

activityRoutes.get('/', async (c) => {
  const query = z
    .object({
      before: z.iso.datetime().optional(),
      kind: z.enum(['orders', 'swaps', 'connections', 'alerts', 'shortcuts']).optional(),
      mode: ModeSchema.optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      connectionId: z.string().min(1).max(64).optional(),
    })
    .safeParse(c.req.query())
  if (!query.success) return c.json({ error: 'Bad activity query.' }, 400)
  const limit = query.data.limit ?? ACTIVITY_PAGE
  const rows = await listActivity(c.get('userId'), {
    limit: limit + 1,
    before: query.data.before ? new Date(query.data.before) : undefined,
    kind: query.data.kind,
    mode: query.data.mode ?? (await getViewMode(c.get('userId'))),
    connectionId: query.data.connectionId,
  })
  const page = rows.slice(0, limit)
  return c.json({
    activity: page,
    next: rows.length > limit ? page[page.length - 1]?.createdAt.toISOString() : null,
  })
})

/**
 * After an app connects: if the user had nothing in the mode they're viewing,
 * switch to this app's mode so the dashboard and glasses show it at once.
 */
async function connected(userId: string, mode: 'live' | 'test'): Promise<void> {
  const viewMode = await getViewMode(userId)
  if (
    viewMode !== mode &&
    !(await liveConnections(userId)).some((c) => c.mode === viewMode && supportsNetwork(c.venue, c.mode))
  ) {
    await setViewMode(userId, mode)
  }
  await liveFor(userId).connectionsChanged()
}

/** Only non-sensitive metadata ever leaves the server. */
function publicMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    'agentAddress',
    'agentName',
    'validUntil',
    'permissions',
    'ipLocked',
    'hedgeMode',
    'signer',
    'sessionAddress',
    'sessionStatus',
    'tradingPaused',
    // Wallets: the address as people know it, the networks allowed, which app.
    'address',
    'chains',
    'walletApp',
    'walletName',
  ]
  return Object.fromEntries(Object.entries(meta).filter(([key]) => allowed.includes(key)))
}

/**
 * Tidy pasted keys: exchanges' keys never contain whitespace. Coinbase keys
 * come as a downloaded file, so the whole file can be pasted into either box.
 */
function normalizeCredentials(
  venue: CexVenue,
  input: { apiKey: string; secret: string; passphrase?: string },
): CexCredentials {
  let apiKey = input.apiKey
  let secret = input.secret
  if (venue === 'coinbase') {
    for (const pasted of [secret, apiKey]) {
      try {
        const file = JSON.parse(pasted) as { name?: string; id?: string; privateKey?: string }
        if (file.privateKey) {
          secret = file.privateKey
          apiKey = file.name ?? file.id ?? apiKey
        }
      } catch {
        // Not the key file; use the boxes as typed.
      }
    }
    secret = secret.replace(/\\n/g, '\n').trim()
    apiKey = apiKey.trim()
  } else {
    apiKey = apiKey.replace(/\s+/g, '')
    secret = secret.replace(/\s+/g, '')
  }
  return { apiKey, secret, passphrase: input.passphrase || undefined }
}
