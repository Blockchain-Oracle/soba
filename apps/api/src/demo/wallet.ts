import { DEMO_WALLET_NAME, VENUES } from '@soba/core'
import { Address } from '@ton/core'
import { and, eq, inArray } from 'drizzle-orm'
import { type Hex, parseEther, parseUnits } from 'viem'
import { type ConnectionRow, createConnection, liveConnections, logActivity } from '../connections/repo'
import { db } from '../db/client'
import { connection, contact, demoWallet } from '../db/schema'
import { env } from '../env'
import { deleteSecret, readSecret, storeSecret } from '../vault'
import { caip, chainByKey } from '../wallets/evm/chains'
import { commentPayload, type TonMessage } from '../wallets/ton/connect'
import {
  DEMO_EVM_CHAIN,
  evmAddressOf,
  evmBalance,
  evmSendTx,
  evmSettled,
  evmTransfer,
  newEvmKey,
} from './evm-signer'
import { oneAtATime } from './serial'
import { newTonWallet, tonAddressOf, tonBalance, tonServerSend } from './ton-signer'

/**
 * The Sōba demo wallet: the wallet half of a demo account. Sōba makes an EVM
 * address (used on Arbitrum Sepolia) and a TON testnet address, holds their keys in the vault, funds
 * them with test coins from house wallets, and signs their sends itself; there
 * is no wallet app to approve in, and the lens says so. They sit in the Demo
 * world as the Trust Wallet (EVM) and Gram Wallet (TON) slots, marked
 * `custody: 'server'`, so balances, contacts, sends and Activity work as for a
 * person's own wallet. Connecting their own Trust or Gram in Demo replaces it.
 */
export const DEMO_WALLET = {
  name: DEMO_WALLET_NAME,
  /** Test ETH per demo wallet on Arbitrum Sepolia (gas is a few cents of a cent there). */
  grantEth: '0.001',
  /** Test TON per demo wallet. */
  grantTon: '0.2',
  /** The house keeps this much back for its own gas. */
  houseReserveEth: '0.0005',
  houseReserveTon: '0.1',
  /** Preset sends: tiny, so a demo wallet can make several. */
  contactEth: 0.0001,
  contactTon: 0.05,
} as const

const NANO = 1_000_000_000n
/** House grants, one at a time (one nonce sequence, one TON seqno). */
const houseQueue = oneAtATime()
const hex = (key: string) => (key.startsWith('0x') ? key : `0x${key}`) as Hex

/** A Sōba-held wallet (it signs its own sends), not one a person approves in an app. */
export function isServerWallet(conn: Pick<ConnectionRow, 'meta'>): boolean {
  return conn.meta.custody === 'server'
}

/**
 * What to call a wallet connection: the demo wallet by its own name and its coin (it has an ETH
 * side and a TON side, both shown), any other by its app's.
 */
export function walletName(conn: Pick<ConnectionRow, 'venue' | 'meta'>): string {
  if (!isServerWallet(conn)) return VENUES[conn.venue].name
  return `${DEMO_WALLET.name} · ${conn.venue === 'gram' ? 'TON' : 'ETH'}`
}

/** The EVM network a wallet receives test coins on in Demo: the demo wallet's own, or Base Sepolia. */
export function testReceiveNetwork(conn: Pick<ConnectionRow, 'meta'>): string {
  return isServerWallet(conn) ? 'Arbitrum Sepolia' : 'Base Sepolia'
}

export function demoWalletReady(): boolean {
  return Boolean(env.TRY_EVM_FUNDER)
}

function houseEvm(): Hex | null {
  return env.TRY_EVM_FUNDER ? hex(env.TRY_EVM_FUNDER) : null
}

function houseTon(): string | null {
  return env.TRY_TON_FUNDER?.trim().split(/\s+/).join(' ') ?? null
}

async function saveError(userId: string, error: unknown): Promise<void> {
  await db
    .update(demoWallet)
    .set({ lastError: String(error).slice(0, 300) })
    .where(eq(demoWallet.userId, userId))
}

/**
 * Give this user a funded demo wallet, once (EVM always, TON when the house has
 * test TON). Safe to call again: a wallet already funded is never funded twice,
 * and a Demo Trust or Gram the person connected themselves is left alone.
 */
export async function provisionDemoWallet(
  userId: string,
  opts: { guest: boolean },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const house = houseEvm()
  if (!house) return { ok: false, reason: 'The demo wallet isn’t set up on this server' }
  return houseQueue(async () => {
    // Written outside this transaction: coins move on chain whatever happens here.
    let [row] = await db.select().from(demoWallet).where(eq(demoWallet.userId, userId))
    if (!row || row.state === 'returned') {
      const evm = newEvmKey()
      const ton = await newTonWallet()
      const evmSecretId = await storeSecret(userId, evm.privateKey)
      const tonSecretId = await storeSecret(userId, ton.mnemonic)
      if (row) await db.delete(demoWallet).where(eq(demoWallet.userId, userId))
      ;[row] = await db
        .insert(demoWallet)
        .values({
          userId,
          state: 'funding',
          evmAddress: evm.address.toLowerCase(),
          evmSecretId,
          tonAddress: ton.address,
          tonSecretId,
        })
        .returning()
    }
    if (!row) return { ok: false, reason: 'Couldn’t make the demo wallet' }
    // A fresh attempt: only what goes wrong this time is kept.
    if (row.lastError)
      await db.update(demoWallet).set({ lastError: null }).where(eq(demoWallet.userId, userId))
    const live = await liveConnections(userId)
    const holds = (venue: 'trust' | 'gram', id: string | null) =>
      live.find((c) => c.venue === venue && c.mode === 'test' && c.id !== id)

    // EVM: funded on Arbitrum Sepolia, then its Demo slot (unless they brought their own).
    if (row.grantedWei === '0') {
      const grant = parseEther(DEMO_WALLET.grantEth)
      const have = await evmBalance(DEMO_EVM_CHAIN, row.evmAddress as `0x${string}`).catch(() => 0n)
      if (have === 0n) {
        const houseHas = await evmBalance(DEMO_EVM_CHAIN, evmAddressOf(house)).catch(() => 0n)
        if (houseHas < grant + parseEther(DEMO_WALLET.houseReserveEth)) {
          await saveError(userId, `house has ${houseHas} wei`)
          return { ok: false, reason: 'Demo wallet test coins have run out for now' }
        }
        try {
          const hash = await evmTransfer({
            privateKey: house,
            chainKey: DEMO_EVM_CHAIN,
            to: row.evmAddress as `0x${string}`,
            amount: { native: grant },
          })
          if ((await evmSettled(DEMO_EVM_CHAIN, hash)) !== 'success') throw new Error('grant not settled')
        } catch (error) {
          await saveError(userId, error)
          return { ok: false, reason: 'The demo wallet’s test coins didn’t arrive, try again' }
        }
      }
      await db
        .update(demoWallet)
        .set({ grantedWei: String(grant) })
        .where(eq(demoWallet.userId, userId))
    }
    if (!holds('trust', null)) {
      // Only the network it's funded on, so sends and balances open there.
      const chains = [DEMO_EVM_CHAIN]
        .map((key) => chainByKey(key))
        .flatMap((chain) => (chain ? [caip(chain)] : []))
      const row2 = await createConnection({
        userId,
        venue: 'trust',
        mode: 'test',
        accountRef: row.evmAddress,
        secretId: null,
        status: 'active',
        label: DEMO_WALLET.name,
        meta: { custody: 'server', chains, walletName: DEMO_WALLET.name },
      })
      await db.update(demoWallet).set({ evmConnectionId: row2.id }).where(eq(demoWallet.userId, userId))
      await logActivity({
        userId,
        connectionId: row2.id,
        venue: 'trust',
        mode: 'test',
        kind: 'connect',
        status: 'done',
        summary: `Sōba set up a demo wallet on Arbitrum Sepolia with ${DEMO_WALLET.grantEth} test ETH`,
        detail: { account: DEMO_WALLET.name },
      })
    }

    // Someone to send to, as soon as there's a wallet to send from.
    if (opts.guest) await addPresetContacts(userId)

    // TON: only once the house has test TON to give. The grant counts once the network accepted
    // it (sent non-bounceable, so it stays on the fresh wallet); coins already there from an
    // earlier grant count too, so it's never sent twice. Nothing here waits for a block: every
    // demo start shares this queue.
    const tonHouse = houseTon()
    if (tonHouse && row.grantedNano === '0' && !holds('gram', null)) {
      const grant = BigInt(Math.round(Number(DEMO_WALLET.grantTon) * 1e9))
      const reserve = BigInt(Math.round(Number(DEMO_WALLET.houseReserveTon) * 1e9))
      try {
        let given = (await tonBalance(row.tonAddress)) > 0n
        if (!given && (await tonBalance(await tonAddressOf(tonHouse))) >= grant + reserve) {
          await tonServerSend({
            mnemonic: tonHouse,
            messages: [
              { address: row.tonAddress, amount: String(grant), payload: commentPayload('Sōba demo') },
            ],
          })
          given = true
        }
        if (given) {
          await db
            .update(demoWallet)
            .set({ grantedNano: String(grant) })
            .where(eq(demoWallet.userId, userId))
          const gram = await createConnection({
            userId,
            venue: 'gram',
            mode: 'test',
            accountRef: Address.parse(row.tonAddress).toRawString(),
            secretId: null,
            status: 'active',
            label: DEMO_WALLET.name,
            meta: { custody: 'server', address: row.tonAddress, walletApp: DEMO_WALLET.name },
          })
          await db.update(demoWallet).set({ tonConnectionId: gram.id }).where(eq(demoWallet.userId, userId))
        }
      } catch (error) {
        console.warn(`[demo] demo wallet TON failed: ${String(error).slice(0, 200)}`)
        await saveError(userId, `ton: ${String(error)}`)
      }
    }

    await db.update(demoWallet).set({ state: 'ready' }).where(eq(demoWallet.userId, userId))
    return { ok: true }
  })
}

/** A demo account starts with someone to send to: Sōba's house wallets, so test coins come back round. */
async function addPresetContacts(userId: string): Promise<void> {
  const [any] = await db.select({ id: contact.id }).from(contact).where(eq(contact.userId, userId)).limit(1)
  if (any) return
  const house = houseEvm()
  const tonHouse = houseTon()
  const rows: (typeof contact.$inferInsert)[] = []
  if (house)
    rows.push({
      id: crypto.randomUUID(),
      userId,
      name: 'Sōba house',
      family: 'evm',
      address: evmAddressOf(house).toLowerCase(),
      asset: 'ETH',
      chain: 'arbitrum',
      amount: DEMO_WALLET.contactEth,
    })
  if (tonHouse)
    rows.push({
      id: crypto.randomUUID(),
      userId,
      name: 'Sōba house',
      family: 'ton',
      address: await tonAddressOf(tonHouse),
      asset: 'TON',
      chain: null,
      amount: DEMO_WALLET.contactTon,
    })
  if (rows.length) await db.insert(contact).values(rows)
}

/** The demo wallet row behind a connection, with the user that owns its keys. */
async function keysFor(conn: ConnectionRow, family: 'evm' | 'ton'): Promise<string> {
  const [row] = await db.select().from(demoWallet).where(eq(demoWallet.userId, conn.userId))
  const secretId = family === 'evm' ? row?.evmSecretId : row?.tonSecretId
  const linked = family === 'evm' ? row?.evmConnectionId : row?.tonConnectionId
  if (!row || !secretId || linked !== conn.id) throw new Error('This demo wallet’s key is missing')
  return readSecret(conn.userId, secretId)
}

/** A demo wallet's EVM send, signed by Sōba: native or a token, in the chain's units. */
export async function serverEvmSend(
  conn: ConnectionRow,
  input: {
    chainKey: string
    to: `0x${string}`
    asset: string
    amount: number
    decimals?: number
  },
): Promise<Hex> {
  const chain = chainByKey(input.chainKey)
  if (!chain) throw new Error('Unknown network')
  const privateKey = hex(await keysFor(conn, 'evm'))
  if (input.asset === chain.native)
    return evmTransfer({
      privateKey,
      chainKey: chain.key,
      to: input.to,
      amount: { native: parseEther(String(input.amount)) },
    })
  const token = chain.tokens.find((t) => t.symbol === input.asset)
  if (!token || input.decimals === undefined)
    throw new Error(`${input.asset} isn’t sent on ${chain.name} here`)
  return evmTransfer({
    privateKey,
    chainKey: chain.key,
    to: input.to,
    amount: { token: token.address, units: parseUnits(String(input.amount), input.decimals) },
  })
}

/** A demo wallet's built EVM transaction (a swap and its approval), signed by Sōba. */
export async function serverEvmSendTx(
  conn: ConnectionRow,
  chainKey: string,
  tx: { to: `0x${string}`; data: `0x${string}`; value: bigint; gas?: bigint },
): Promise<Hex> {
  return evmSendTx({ privateKey: hex(await keysFor(conn, 'evm')), chainKey, tx })
}

/** A demo wallet's TON transaction, signed by Sōba: the signed message, as a TON Connect wallet returns it. */
export async function serverTonSend(conn: ConnectionRow, messages: TonMessage[]): Promise<string> {
  return tonServerSend({ mnemonic: await keysFor(conn, 'ton'), messages })
}

/**
 * Signing up keeps the demo wallet: its keys are sealed again for the new
 * owner and its rows move, unless the member already has a demo wallet (then
 * the guest's coins go back to the house before the guest is deleted).
 */
export async function claimDemoWallet(guestId: string, userId: string): Promise<void> {
  const [row] = await db.select().from(demoWallet).where(eq(demoWallet.userId, guestId))
  if (!row || row.state === 'returned') return
  const [mine] = await db.select().from(demoWallet).where(eq(demoWallet.userId, userId))
  // The member already has one: the guest's coins go back now, while its keys still exist.
  if (mine) return retireDemoWallet(guestId)
  const reseal = async (secretId: string | null) =>
    secretId ? storeSecret(userId, await readSecret(guestId, secretId)) : null
  const evmSecretId = await reseal(row.evmSecretId)
  const tonSecretId = await reseal(row.tonSecretId)
  const theirs = await liveConnections(userId)
  const keep = async (id: string | null, venue: 'trust' | 'gram') => {
    if (!id || theirs.some((c) => c.venue === venue && c.mode === 'test')) return null
    await db.update(connection).set({ userId }).where(eq(connection.id, id))
    return id
  }
  await db.insert(demoWallet).values({
    ...row,
    userId,
    evmSecretId,
    tonSecretId,
    evmConnectionId: await keep(row.evmConnectionId, 'trust'),
    tonConnectionId: await keep(row.tonConnectionId, 'gram'),
    updatedAt: new Date(),
  })
  await db.delete(demoWallet).where(eq(demoWallet.userId, guestId))
  for (const id of [row.evmSecretId, row.tonSecretId]) if (id) await deleteSecret(id).catch(() => {})
}

/**
 * A demo account ends: what's left in its demo wallet goes back to the house
 * (EVM less the gas to send it; TON with everything that remains), then its
 * rows close. A send that fails leaves the coins where they are, on a testnet.
 */
export async function retireDemoWallet(userId: string): Promise<void> {
  const [row] = await db.select().from(demoWallet).where(eq(demoWallet.userId, userId))
  if (!row || row.state === 'returned') return
  await db.update(demoWallet).set({ state: 'returning' }).where(eq(demoWallet.userId, userId))
  // A failed return throws after both were tried: the row stays 'returning' and the guest (with
  // its keys) is kept for the next sweep.
  const failures: unknown[] = []
  const house = houseEvm()
  if (house && row.evmSecretId) {
    try {
      const key = hex(await readSecret(userId, row.evmSecretId))
      const have = await evmBalance(DEMO_EVM_CHAIN, row.evmAddress as `0x${string}`)
      // Arbitrum's fee includes its L1 part: keep a margin so the sweep never fails for gas.
      const fee = parseEther('0.00005')
      if (have > fee)
        await evmTransfer({
          privateKey: key,
          chainKey: DEMO_EVM_CHAIN,
          to: evmAddressOf(house),
          amount: { native: have - fee },
        })
    } catch (error) {
      failures.push(error)
    }
  }
  const tonHouse = houseTon()
  if (tonHouse && row.tonSecretId && row.grantedNano !== '0') {
    try {
      const have = await tonBalance(row.tonAddress)
      if (have > NANO / 20n)
        await tonServerSend({
          mnemonic: await readSecret(userId, row.tonSecretId),
          messages: [{ address: await tonAddressOf(tonHouse), amount: '0' }],
          carryAll: true,
        })
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length) {
    await saveError(userId, failures.map(String).join(' · '))
    throw failures[0]
  }
  const ids = [row.evmConnectionId, row.tonConnectionId].filter((id): id is string => Boolean(id))
  if (ids.length)
    await db
      .update(connection)
      .set({ status: 'revoked' })
      .where(and(inArray(connection.id, ids), eq(connection.userId, userId)))
  await db.update(demoWallet).set({ state: 'returned' }).where(eq(demoWallet.userId, userId))
}
