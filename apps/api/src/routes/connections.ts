import { ModeSchema, VENUES } from '@soba/core'
import { Hono } from 'hono'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { z } from 'zod'
import {
  createConnection,
  dropStalePending,
  getConnection,
  listActivity,
  listConnections,
  liveConnections,
  logActivity,
  revokeConnection,
  setConnectionSecret,
  setConnectionStatus,
  vacateSlot,
} from '../connections/repo'
import { liveFor } from '../live/user-live'
import { egressIps } from '../net/egress'
import { getViewMode, setViewMode } from '../settings'
import { readSecret, storeSecret } from '../vault'
import type { CexCredentials, CexVenue } from '../venues/cex/exchange'
import { checkKey } from '../venues/cex/keys'
import { info } from '../venues/hyperliquid/clients'
import { fetchOpenPositions, findAccount, toPrediction } from '../venues/polymarket/data'
import { tradingAvailability } from '../venues/polymarket/region'
import {
  builderCredentials,
  builderHeaders,
  forgetSessionClient,
  isBuilderSignable,
  sessionKeyStatus,
} from '../venues/polymarket/trading'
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
  if (row?.venue !== 'hyperliquid') return c.json({ error: 'Connection not found.' }, 404)
  const agentAddress = String(row.meta.agentAddress ?? '').toLowerCase()
  const agents = await info[row.mode].extraAgents({ user: row.accountRef as `0x${string}` })
  const approved = agents.some((a) => a.address.toLowerCase() === agentAddress)
  if (!approved) {
    return c.json({ error: "Hyperliquid doesn't show the approval yet. Try again in a few seconds." }, 409)
  }
  await vacateSlot(userId, 'hyperliquid', row.mode, row.id)
  await setConnectionStatus(row.id, 'active')
  await logActivity({
    userId,
    connectionId: row.id,
    venue: 'hyperliquid',
    mode: row.mode,
    kind: 'connect',
    status: 'done',
    summary: `Connected ${VENUES.hyperliquid.name} ${row.mode === 'test' ? 'Practice' : 'Live'}`,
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
  const body = z.object({ address: AddressSchema }).safeParse(await c.req.json())
  if (!body.success) return c.json({ error: 'Send a wallet address (0x followed by 40 characters).' }, 400)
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
    summary: `Connected ${VENUES.polymarket.name} ${mode === 'test' ? 'Practice' : 'Live'}`,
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
  if (row?.venue !== 'polymarket' || !row.secretId || !sessionAddress) {
    return c.json({ error: 'Start again: there is no session key waiting.' }, 404)
  }
  const sessionKey = await readSecret(userId, row.secretId)
  const status = await sessionKeyStatus(row.accountRef, sessionKey, sessionAddress).catch(() => ({
    active: false,
  }))
  if (!status.active) {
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
    summary: `Connected ${VENUES[venue].name} ${mode === 'test' ? 'Practice' : 'Live'}`,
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
    summary: `Disconnected ${VENUES[row.venue].name} ${row.mode === 'test' ? 'Practice' : 'Live'}`,
  })
  await liveFor(userId).connectionsChanged()
  return c.json({ ok: true })
})

export const activityRoutes = new Hono<AuthedEnv>()

const ACTIVITY_PAGE = 30

/** Activity a page at a time (`before` = the last item's time), optionally only trades or connections. */
activityRoutes.get('/', async (c) => {
  const query = z
    .object({
      before: z.iso.datetime().optional(),
      kind: z.enum(['orders', 'connections', 'alerts']).optional(),
      mode: ModeSchema.optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    })
    .safeParse(c.req.query())
  if (!query.success) return c.json({ error: 'Bad activity query.' }, 400)
  const limit = query.data.limit ?? ACTIVITY_PAGE
  const rows = await listActivity(c.get('userId'), {
    limit: limit + 1,
    before: query.data.before ? new Date(query.data.before) : undefined,
    kind: query.data.kind,
    mode: query.data.mode,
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
  if (viewMode !== mode && !(await liveConnections(userId)).some((c) => c.mode === viewMode)) {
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
