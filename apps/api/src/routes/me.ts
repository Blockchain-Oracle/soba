import { randomUUID } from 'node:crypto'
import { ModeSchema } from '@soba/core'
import { asc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { getAddress } from 'viem'
import { parseSiweMessage } from 'viem/siwe'
import { z } from 'zod'
import { auth } from '../auth'
import { SIWE_DOMAIN, verifyWalletMessage } from '../auth/wallet'
import { db } from '../db/client'
import { walletAddress } from '../db/schema'
import { fillDemoIfEmpty, keepDemoFilled } from '../demo/start'
import { hub } from '../gateway/hub'
import { liveFor } from '../live/user-live'
import { getViewMode, setViewMode } from '../settings'
import type { AuthedEnv } from './middleware'

export const me = new Hono<AuthedEnv>()

/** The signed-in user's settings that follow them everywhere. */
me.get('/', async (c) => {
  const userId = c.get('userId')
  const viewMode = await getViewMode(userId)
  // Opening the app in Demo finds it set up, even for a member who was already there.
  if (viewMode === 'test' && !c.get('guest')) keepDemoFilled(userId)
  return c.json({ viewMode, glassesOnline: hub.glassesCount(userId) > 0 })
})

/** Real or Demo: the website and the glasses switch together. */
me.put('/mode', async (c) => {
  const userId = c.get('userId')
  const body = z.object({ mode: ModeSchema }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Send mode "live" or "test".' }, 400)
  // A visitor trying Sōba has practice money only: Real needs their own account.
  if (c.get('guest') && body.data.mode === 'live')
    return c.json({ error: 'Real money needs your own account. Sign up free.' }, 403)
  await setViewMode(userId, body.data.mode)
  // Demo is never empty: a member's first visit fills it with Sōba's demo accounts
  // (their own Hyperliquid Testnet, lent exchange seats). Their own logins stay theirs.
  if (body.data.mode === 'test' && !c.get('guest')) await fillDemoIfEmpty(userId)
  // A running engine re-syncs and tells every open tab (and the glasses deck) itself.
  await liveFor(userId).modeChanged()
  return c.json({ viewMode: body.data.mode })
})

/** Wallets that sign in to this account. */
me.get('/wallets', async (c) => {
  const rows = await db
    .select()
    .from(walletAddress)
    .where(eq(walletAddress.userId, c.get('userId')))
    .orderBy(asc(walletAddress.createdAt))
  return c.json({
    wallets: rows.map((w) => ({
      address: w.address,
      chainId: w.chainId,
      primary: w.isPrimary,
      addedAt: w.createdAt,
    })),
  })
})

/**
 * Add a wallet to the signed-in account: the same signed message as wallet
 * sign-in (nonce from /api/auth/siwe/nonce), checked the same way, but it
 * attaches the wallet instead of signing in. A wallet belongs to one account.
 */
me.post('/wallets', async (c) => {
  const userId = c.get('userId')
  const body = z
    .object({ message: z.string().min(1).max(4_000), signature: z.string().regex(/^0x[0-9a-fA-F]+$/) })
    .safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Send the signed message and its signature.' }, 400)
  const { message, signature } = body.data
  const parsed = parseSiweMessage(message)
  if (!parsed.address || !parsed.chainId || !parsed.nonce || parsed.domain !== SIWE_DOMAIN) {
    return c.json({ error: 'That message isn’t a Sōba sign-in request.' }, 400)
  }
  if (parsed.expirationTime && parsed.expirationTime.getTime() < Date.now()) {
    return c.json({ error: 'The request expired. Try again.' }, 400)
  }
  const ctx = await auth.$context
  if (!(await ctx.internalAdapter.consumeVerificationValue(`siwe:${parsed.nonce}`))) {
    return c.json({ error: 'The request expired. Try again.' }, 401)
  }
  const address = getAddress(parsed.address)
  if (!(await verifyWalletMessage({ message, signature, address, chainId: parsed.chainId }))) {
    return c.json({ error: 'The signature doesn’t match this wallet.' }, 401)
  }
  const existing = await db.select().from(walletAddress).where(eq(walletAddress.address, address))
  if (existing.some((w) => w.userId !== userId)) {
    return c.json({ error: 'This wallet already signs in to another Sōba account.' }, 409)
  }
  if (existing.length === 0) {
    const mine = await db.select().from(walletAddress).where(eq(walletAddress.userId, userId)).limit(1)
    await db.insert(walletAddress).values({
      id: randomUUID(),
      userId,
      address,
      chainId: parsed.chainId,
      isPrimary: mine.length === 0,
    })
    await ctx.internalAdapter.createAccount({
      userId,
      providerId: 'siwe',
      accountId: `${address}:${parsed.chainId}`,
    })
  }
  // Already this account's: nothing to add (the page says so rather than doing nothing).
  return c.json({ ok: true, address, already: existing.length > 0 })
})
