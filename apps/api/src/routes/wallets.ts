import { ModeSchema, supportsNetwork, VENUES } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  activateWalletConnection,
  createConnection,
  dropStalePending,
  getConnection,
  liveConnections,
  logActivity,
  revokeConnection,
  vacateSlot,
} from '../connections/repo'
import { liveFor } from '../live/user-live'
import { ensureWalletAlert } from '../nansen/wallet-alerts'
import { getViewMode, setViewMode } from '../settings'
import {
  addContact,
  checkContact,
  deleteContact,
  listContacts,
  MAX_CONTACTS,
  NewContactSchema,
} from '../wallets/contacts'
import { CONTACT_CHAINS, caip, walletChains } from '../wallets/evm/chains'
import { sessionAccount, startWcPairing, walletConnectEnabled } from '../wallets/evm/walletconnect'
import {
  friendlyTon,
  isTonManifestError,
  startTonPairing,
  TON_MAINNET_ONLY,
  TON_WALLET_APPS,
  tonWallets,
} from '../wallets/ton/connect'
import type { AuthedEnv } from './middleware'

/**
 * Connecting a wallet: the server starts a pairing and returns a link (shown as
 * a QR on a computer, a button on a phone); the website polls until the
 * wallet answers. The session then lives on the server, so the glasses can
 * send without a browser open. Also: the contacts the glasses send to.
 */
export const walletConnections = new Hono<AuthedEnv>()

/** A pairing the wallet hasn't answered in this long is dropped. */
const PAIRING_WAIT_MS = 10 * 60_000

type Pairing = { status: 'waiting' } | { status: 'connected' } | { status: 'failed'; error: string }
const pairings = new Map<string, Pairing>()

function forgetLater(id: string): void {
  setTimeout(() => pairings.delete(id), PAIRING_WAIT_MS * 2).unref()
}

/** Same as other apps: if nothing was in the viewed mode, show the new wallet's mode. */
async function afterConnect(userId: string, mode: 'live' | 'test'): Promise<void> {
  const viewMode = await getViewMode(userId)
  if (
    viewMode !== mode &&
    !(await liveConnections(userId)).some((c) => c.mode === viewMode && supportsNetwork(c.venue, c.mode))
  ) {
    await setViewMode(userId, mode)
  }
  await liveFor(userId).connectionsChanged()
}

async function fail(userId: string, id: string, error: string): Promise<void> {
  pairings.set(id, { status: 'failed', error })
  const row = await getConnection(userId, id)
  if (row && row.status === 'pending') await revokeConnection(row)
}

/** The TON wallets offered (Gram first), for the website's picker. */
walletConnections.get('/gram/wallets', async (c) => {
  const wallets = await tonWallets().catch(() => [])
  return c.json({
    wallets: wallets.map((w) => ({ app: w.appName, name: w.name, imageUrl: w.imageUrl })),
  })
})

walletConnections.post('/gram/start', async (c) => {
  const userId = c.get('userId')
  const body = z
    .object({ mode: ModeSchema, app: z.enum(TON_WALLET_APPS).default('gramwallet') })
    .safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: 'Pick a wallet.' }, 400)
  const { mode, app } = body.data
  const name = (await tonWallets().catch(() => [])).find((w) => w.appName === app)?.name ?? 'Your wallet'
  if (mode === 'test' && TON_MAINNET_ONLY.includes(app))
    return c.json(
      { error: `${name}’s Gram wallet only works on mainnet. Use My Wallet or wallet.ton.org for Practice.` },
      400,
    )
  await dropStalePending(userId)
  const row = await createConnection({
    userId,
    venue: 'gram',
    mode,
    accountRef: 'pending',
    secretId: null,
    meta: {},
  })
  let pairing: Awaited<ReturnType<typeof startTonPairing>>
  try {
    pairing = await startTonPairing(row.id, mode, app)
  } catch {
    await revokeConnection(row)
    return c.json({ error: 'Couldn’t start connecting. Try again.' }, 502)
  }
  pairings.set(row.id, { status: 'waiting' })
  forgetLater(row.id)
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('expired')), PAIRING_WAIT_MS).unref(),
  )
  void Promise.race([pairing.connected, timeout])
    .then(async ({ address, walletApp }) => {
      await vacateSlot(userId, 'gram', mode, row.id)
      await activateWalletConnection(row.id, address, { walletApp, address: friendlyTon(address, mode) })
      pairings.set(row.id, { status: 'connected' })
      await logActivity({
        userId,
        connectionId: row.id,
        venue: 'gram',
        mode,
        kind: 'connect',
        status: 'done',
        summary: `Connected ${name}`,
      })
      await afterConnect(userId, mode)
    })
    .catch((error: unknown) => {
      const message = String(error instanceof Error ? error.message : error)
      const kind = error instanceof Error ? error.name : ''
      if (isTonManifestError(error)) console.error('[gram] a wallet could not read the TON Connect manifest')
      // The words for each failure (`10-connect-wallets-and-polymarket.md` §2c).
      void fail(
        userId,
        row.id,
        isTonManifestError(error)
          ? `${name} couldn’t read Sōba’s details, so it stopped. This is a problem on our side; we’ve been told.`
          : kind === 'WalletWrongNetworkError' || /wrong ?network/i.test(message)
            ? mode === 'test'
              ? `${name} is on mainnet, but this is Practice. Switch ${name} to testnet, or connect it in Real.`
              : `${name} is on testnet. Switch it to mainnet, or connect it in Practice.`
            : kind === 'UserRejectsError' || /reject|declin/i.test(message)
              ? `You declined in ${name}. Nothing was connected.`
              : /expired/.test(message)
                ? `No answer from ${name} in 10 minutes. Start again.`
                : `${name} didn’t connect. Start again.`,
      )
    })
  return c.json({ connectionId: row.id, link: pairing.link })
})

walletConnections.post('/trust/start', async (c) => {
  const userId = c.get('userId')
  if (!walletConnectEnabled())
    return c.json({ error: 'Trust Wallet can’t be connected on this server yet.' }, 503)
  const body = z.object({ mode: ModeSchema }).safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: 'Pick Real or Practice.' }, 400)
  const { mode } = body.data
  await dropStalePending(userId)
  const row = await createConnection({
    userId,
    venue: 'trust',
    mode,
    accountRef: 'pending',
    secretId: null,
    meta: {},
  })
  let pairing: Awaited<ReturnType<typeof startWcPairing>>
  try {
    pairing = await startWcPairing(mode)
  } catch {
    await revokeConnection(row)
    return c.json({ error: 'Couldn’t start connecting. Try again.' }, 502)
  }
  pairings.set(row.id, { status: 'waiting' })
  forgetLater(row.id)
  void pairing
    .approval()
    .then(async (session) => {
      const account = sessionAccount(session)
      const wanted = new Set(walletChains(mode).map(caip))
      const chains = (account?.chains ?? []).filter((chain) => wanted.has(chain))
      if (!account || chains.length === 0) {
        await fail(
          userId,
          row.id,
          mode === 'test'
            ? 'Trust Wallet didn’t allow any test network. In the Trust Wallet browser extension: Settings → Developer Settings → Enable Testnets. Or connect it in Real.'
            : 'Trust Wallet didn’t share an account. Start again.',
        )
        return
      }
      await vacateSlot(userId, 'trust', mode, row.id)
      await activateWalletConnection(row.id, account.address, {
        topic: session.topic,
        chains,
        walletName: session.peer.metadata.name,
      })
      pairings.set(row.id, { status: 'connected' })
      await logActivity({
        userId,
        connectionId: row.id,
        venue: 'trust',
        mode,
        kind: 'connect',
        status: 'done',
        summary: `Connected ${VENUES.trust.name}`,
      })
      // Live wallets: Nansen tells Sōba when money moves in or out.
      const connected = await getConnection(userId, row.id)
      if (connected) void ensureWalletAlert(connected).catch(() => {})
      await afterConnect(userId, mode)
    })
    .catch(() => void fail(userId, row.id, 'The wallet didn’t connect. Try again.'))
  return c.json({ connectionId: row.id, uri: pairing.uri })
})

/** Where a pairing stands, for the website to poll. */
walletConnections.get('/:id/pairing', async (c) => {
  const id = c.req.param('id')
  const row = await getConnection(c.get('userId'), id)
  if (!row) return c.json({ error: 'Connection not found.' }, 404)
  const pairing = pairings.get(id)
  if (pairing) return c.json(pairing)
  if (row.status === 'active' || row.status === 'error') return c.json({ status: 'connected' })
  return c.json({ status: 'failed', error: 'This link expired. Start again.' })
})

// ── Contacts ─────────────────────────────────────────────────────────────

export const contactRoutes = new Hono<AuthedEnv>()

contactRoutes.get('/', async (c) => {
  const contacts = await listContacts(c.get('userId'))
  return c.json({ contacts, networks: CONTACT_CHAINS })
})

contactRoutes.post('/', async (c) => {
  const userId = c.get('userId')
  const body = NewContactSchema.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'Check the contact.' }, 400)
  if ((await listContacts(userId)).length >= MAX_CONTACTS) {
    return c.json({ error: `Keep it to ${MAX_CONTACTS} contacts: the glasses show one send each.` }, 400)
  }
  const checked = checkContact(body.data)
  if (!checked.ok) return c.json({ error: checked.error }, 400)
  const contact = await addContact(userId, body.data, checked.address, checked.chain)
  await liveFor(userId).contactsChanged()
  return c.json({ contact })
})

contactRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const removed = await deleteContact(userId, c.req.param('id'))
  if (!removed) return c.json({ error: 'Contact not found.' }, 404)
  await liveFor(userId).contactsChanged()
  return c.json({ ok: true })
})
