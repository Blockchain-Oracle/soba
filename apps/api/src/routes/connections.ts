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
  logActivity,
  revokeConnection,
  setConnectionStatus,
} from '../connections/repo'
import { liveFor } from '../live/user-live'
import { egressIps } from '../net/egress'
import { storeSecret } from '../vault'
import type { CexCredentials, CexVenue } from '../venues/cex/exchange'
import { checkKey } from '../venues/cex/keys'
import { info } from '../venues/hyperliquid/clients'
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
  await setConnectionStatus(row.id, 'active')
  await logActivity({
    userId,
    connectionId: row.id,
    venue: 'hyperliquid',
    mode: row.mode,
    kind: 'connect',
    status: 'done',
    summary: `Connected ${VENUES.hyperliquid.name} (${row.mode === 'test' ? 'testnet' : 'mainnet'})`,
  })
  await liveFor(userId).connectionsChanged()
  return c.json({ ok: true })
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

  // Re-connecting the same account replaces the old key.
  const same = (await listConnections(userId)).filter(
    (r) => r.venue === venue && r.mode === mode && r.accountRef === check.accountRef,
  )
  for (const old of same) await revokeConnection(old)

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
    summary: `Connected ${VENUES[venue].name} (${mode === 'test' ? VENUES[venue].test.label : 'Live'})`,
  })
  await liveFor(userId).connectionsChanged()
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
    summary: `Disconnected ${VENUES[row.venue].name}`,
  })
  await liveFor(userId).connectionsChanged()
  return c.json({ ok: true })
})

export const activityRoutes = new Hono<AuthedEnv>()

activityRoutes.get('/', async (c) => {
  const rows = await listActivity(c.get('userId'))
  return c.json({ activity: rows })
})

/** Only non-sensitive metadata ever leaves the server. */
function publicMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const allowed = ['agentAddress', 'agentName', 'validUntil', 'permissions', 'ipLocked', 'hedgeMode']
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
