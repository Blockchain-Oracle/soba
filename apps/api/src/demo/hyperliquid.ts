import { ExchangeClient, HttpTransport } from '@nktkas/hyperliquid'
import { eq } from 'drizzle-orm'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createConnection, liveConnections, logActivity } from '../connections/repo'
import { db } from '../db/client'
import { connection, demoAccount, vaultSecret } from '../db/schema'
import { env } from '../env'
import { deleteSecret, readSecret, storeSecret } from '../vault'
import { AGENT_NAME, agentApprovalName, agentValidUntil } from '../venues/hyperliquid/agent'
import { info } from '../venues/hyperliquid/clients'
import { oneAtATime } from './serial'

/**
 * A demo account's own Hyperliquid Testnet account.
 *
 * Sōba makes a wallet for the person (its key stays in the vault), funds it
 * from the house wallet (`TRY_HL_FUNDER`) with a `usdSend`, then has that
 * wallet approve a trading agent, exactly as a person's own wallet would. The
 * result is an ordinary Demo Hyperliquid login, so every trading path, the
 * daily agent check and the lens work on it unchanged. When the demo ends the
 * money goes back to the house, so the float keeps circulating.
 */
export const DEMO_HL = {
  /** Test USDC granted to each demo account: two $25 copies or a few $20 trades, and the house's ~1,000 stretches to about 20 at once. */
  grantUsd: 50,
  /** How long to wait for a grant to show on Hyperliquid. */
  arriveWithinMs: 20_000,
  pollMs: 1_000,
  /** Left behind when money returns, so a rounding never fails the send. */
  returnDustUsd: 0.01,
  label: 'Demo account set up by Sōba',
} as const

/** One send from the house at a time, across every surface (web, glasses, Telegram). */
/** House grants and returns, one at a time. */
const houseQueue = oneAtATime()

const testnet = new HttpTransport({ isTestnet: true })

type Result = { ok: true; connectionId: string } | { ok: false; reason: string }

const hex = (key: string) => (key.startsWith('0x') ? key : `0x${key}`) as `0x${string}`

function houseWallet() {
  return env.TRY_HL_FUNDER ? privateKeyToAccount(hex(env.TRY_HL_FUNDER)) : null
}

/** Whether this server can give demo accounts their own Hyperliquid. */
export function demoHyperliquidReady(): boolean {
  return Boolean(env.TRY_HL_FUNDER)
}

/** USDC this Testnet account can send now (perps side, where `usdSend` draws from). */
async function withdrawable(address: `0x${string}`): Promise<number> {
  const state = await info.test.clearinghouseState({ user: address })
  return Number(state.withdrawable) || 0
}

async function waitForFunds(address: `0x${string}`): Promise<number> {
  const until = Date.now() + DEMO_HL.arriveWithinMs
  for (;;) {
    const have = await withdrawable(address).catch(() => 0)
    if (have > 0 || Date.now() > until) return have
    await new Promise((r) => setTimeout(r, DEMO_HL.pollMs))
  }
}

async function saveError(userId: string, error: unknown): Promise<void> {
  await db
    .update(demoAccount)
    .set({ lastError: String(error).slice(0, 300) })
    .where(eq(demoAccount.userId, userId))
}

/**
 * Give this user a funded Hyperliquid Testnet login, once. Safe to call again
 * at any time: an existing Demo Hyperliquid login (theirs or a demo one) is
 * kept, and a wallet already funded is never funded twice.
 */
export async function provisionDemoHyperliquid(userId: string): Promise<Result> {
  const house = houseWallet()
  if (!house) return { ok: false, reason: 'Hyperliquid demo isn’t set up on this server' }
  const existing = (await liveConnections(userId)).find((c) => c.venue === 'hyperliquid' && c.mode === 'test')
  if (existing) return { ok: true, connectionId: existing.id }

  return houseQueue(async () => {
    // Rows are written outside this transaction: the money moves on Hyperliquid
    // whatever happens here, so what Sōba knows about it must never roll back.
    let [row] = await db.select().from(demoAccount).where(eq(demoAccount.userId, userId))
    if (row?.state === 'ready' && row.hlConnectionId) {
      const [still] = await db.select().from(connection).where(eq(connection.id, row.hlConnectionId))
      if (still && (still.status === 'active' || still.status === 'error'))
        return { ok: true, connectionId: still.id }
    }
    if (!row || row.state === 'returned') {
      const ownerKey = generatePrivateKey()
      const owner = privateKeyToAccount(ownerKey)
      const ownerSecretId = await storeSecret(userId, ownerKey)
      if (row) await db.delete(demoAccount).where(eq(demoAccount.userId, userId))
      ;[row] = await db
        .insert(demoAccount)
        .values({
          userId,
          state: 'funding',
          hlAddress: owner.address.toLowerCase(),
          hlOwnerSecretId: ownerSecretId,
        })
        .returning()
    }
    if (!row?.hlOwnerSecretId) return { ok: false, reason: 'This demo account’s wallet is missing' }
    const owner = privateKeyToAccount(hex(await readSecret(userId, row.hlOwnerSecretId)))

    // Fund it, unless an earlier attempt already did (a send whose answer was lost).
    let have = await withdrawable(owner.address).catch(() => 0)
    if (have <= 0) {
      const available = await withdrawable(house.address).catch(() => 0)
      if (available < DEMO_HL.grantUsd + 1) {
        await saveError(userId, `house has ${available} USDC`)
        return { ok: false, reason: 'Hyperliquid demo money has run out for now' }
      }
      try {
        await new ExchangeClient({ transport: testnet, wallet: house }).usdSend({
          destination: owner.address,
          amount: String(DEMO_HL.grantUsd),
        })
      } catch (error) {
        // The answer can be lost after the send went through: look before saying it failed.
        if ((await waitForFunds(owner.address)) <= 0) {
          await saveError(userId, error)
          return { ok: false, reason: 'Hyperliquid didn’t take the demo money, try again' }
        }
      }
      have = await waitForFunds(owner.address)
      if (have <= 0) return { ok: false, reason: 'The demo money is still on its way, try again in a moment' }
      await db.update(demoAccount).set({ grantedUsd: DEMO_HL.grantUsd }).where(eq(demoAccount.userId, userId))
    }

    // The wallet approves a trading agent, as a person's own wallet would.
    const agentKey = generatePrivateKey()
    const agentAddress = privateKeyToAccount(agentKey).address
    const validUntil = agentValidUntil()
    try {
      await new ExchangeClient({ transport: testnet, wallet: owner }).approveAgent({
        agentAddress,
        agentName: agentApprovalName(validUntil),
      })
    } catch (error) {
      await saveError(userId, error)
      return { ok: false, reason: 'Hyperliquid didn’t approve the demo login, try again' }
    }
    const secretId = await storeSecret(userId, agentKey)
    const login = await createConnection({
      userId,
      venue: 'hyperliquid',
      mode: 'test',
      accountRef: owner.address.toLowerCase(),
      secretId,
      status: 'active',
      label: DEMO_HL.label,
      meta: { agentAddress, agentName: AGENT_NAME, validUntil, demo: true },
    })
    await db
      .update(demoAccount)
      .set({ state: 'ready', hlConnectionId: login.id, lastError: null })
      .where(eq(demoAccount.userId, userId))
    await logActivity({
      userId,
      connectionId: login.id,
      venue: 'hyperliquid',
      mode: 'test',
      kind: 'connect',
      status: 'done',
      summary: `Hyperliquid Testnet set up for your demo account, ${have.toLocaleString('en-US')} test USDC`,
    })
    return { ok: true, connectionId: login.id }
  })
}

/**
 * The demo ends (a guest expires or deletes their account): the money goes back
 * to the house. Open positions and orders are closed first by the caller's
 * clean-up; whatever is free is returned. Safe to call twice.
 */
export async function returnDemoHyperliquid(userId: string): Promise<void> {
  const house = houseWallet()
  const [row] = await db.select().from(demoAccount).where(eq(demoAccount.userId, userId))
  if (!house || !row?.hlOwnerSecretId || row.state === 'returned') return
  await db.update(demoAccount).set({ state: 'returning' }).where(eq(demoAccount.userId, userId))
  const owner = privateKeyToAccount(hex(await readSecret(userId, row.hlOwnerSecretId)))
  // A failed read or send throws: the row stays 'returning' and the guest (with its key) is kept
  // for the next sweep, rather than deleted with the money still on its wallet.
  const free = Math.floor(((await withdrawable(owner.address)) - DEMO_HL.returnDustUsd) * 100) / 100
  if (free > 0) {
    try {
      await new ExchangeClient({ transport: testnet, wallet: owner }).usdSend({
        destination: house.address,
        amount: String(free),
      })
    } catch (error) {
      await saveError(userId, error)
      throw error
    }
  }
  await db.update(demoAccount).set({ state: 'returned' }).where(eq(demoAccount.userId, userId))
}

/**
 * Sign-up keeps the demo account: its wallet and login move to the new user.
 * Vault secrets are bound to their owner's id, so each is re-sealed for the
 * new user before the guest (and its secrets) are deleted.
 */
export async function claimDemoHyperliquid(guestId: string, userId: string): Promise<void> {
  const [row] = await db.select().from(demoAccount).where(eq(demoAccount.userId, guestId))
  if (!row || row.state === 'returned') return
  const [mine] = await db.select().from(demoAccount).where(eq(demoAccount.userId, userId))
  // The member already has their own: the guest's money goes back now, while its keys still exist
  // (the guest is deleted right after signing up).
  if (mine) return retireDemoHyperliquid(guestId)
  const reseal = async (secretId: string | null) => {
    if (!secretId) return null
    const [secret] = await db.select().from(vaultSecret).where(eq(vaultSecret.id, secretId))
    if (!secret || secret.userId !== guestId) return null
    const moved = await storeSecret(userId, await readSecret(guestId, secretId))
    return moved
  }
  const ownerSecretId = await reseal(row.hlOwnerSecretId)
  const [login] = row.hlConnectionId
    ? await db.select().from(connection).where(eq(connection.id, row.hlConnectionId))
    : []
  const theirs = (await liveConnections(userId)).some((c) => c.venue === 'hyperliquid' && c.mode === 'test')
  if (login && !theirs) {
    const secretId = await reseal(login.secretId)
    await db.update(connection).set({ userId, secretId }).where(eq(connection.id, login.id))
    if (login.secretId) await deleteSecret(login.secretId).catch(() => {})
  }
  await db.insert(demoAccount).values({
    ...row,
    userId,
    hlOwnerSecretId: ownerSecretId,
    hlConnectionId: login && !theirs ? login.id : null,
    updatedAt: new Date(),
  })
  await db.delete(demoAccount).where(eq(demoAccount.userId, guestId))
  if (row.hlOwnerSecretId) await deleteSecret(row.hlOwnerSecretId).catch(() => {})
}

/**
 * A demo account ends (guest expiry or account deletion): cancel its orders,
 * close its positions, then send its test USDC back to the house.
 */
export async function retireDemoHyperliquid(userId: string): Promise<void> {
  const [row] = await db.select().from(demoAccount).where(eq(demoAccount.userId, userId))
  if (!row || row.state === 'returned') return
  if (row.hlConnectionId) {
    const [login] = await db.select().from(connection).where(eq(connection.id, row.hlConnectionId))
    if (login?.secretId && (login.status === 'active' || login.status === 'error')) {
      const { flattenLogin } = await import('../try/flatten')
      await flattenLogin(login, await readSecret(userId, login.secretId)).catch((error) =>
        console.warn(`[demo] closing a demo Hyperliquid account failed: ${String(error).slice(0, 120)}`),
      )
    }
  }
  await returnDemoHyperliquid(userId)
}
