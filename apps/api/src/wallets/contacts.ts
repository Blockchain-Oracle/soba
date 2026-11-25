import { randomUUID } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import { isAddress } from 'viem'
import { z } from 'zod'
import { db } from '../db/client'
import { contact } from '../db/schema'
import { CONTACT_CHAINS } from './evm/chains'
import { parseTonAddress } from './ton/chain'

export type ContactRow = typeof contact.$inferSelect

/** The most contacts one person keeps: the glasses offer one send per contact. */
export const MAX_CONTACTS = 12

const Base = z.object({
  name: z.string().trim().min(1, 'Give them a name').max(24, 'Keep the name under 24 characters'),
  amount: z.number().positive('Enter an amount above zero').max(1_000_000),
})

/** What the website sends to add a contact; checked per family (TON or EVM). */
export const NewContactSchema = z.discriminatedUnion('family', [
  Base.extend({
    family: z.literal('ton'),
    address: z.string().trim(),
    asset: z.literal('TON'),
  }),
  Base.extend({
    family: z.literal('evm'),
    address: z.string().trim(),
    asset: z.string(),
    chain: z.string(),
  }),
])
export type NewContact = z.infer<typeof NewContactSchema>

/** Check a new contact; returns the reason in plain words when it doesn't make sense. */
export function checkContact(
  input: NewContact,
): { ok: true; address: string; chain: string | null } | { ok: false; error: string } {
  if (input.family === 'ton') {
    const raw = parseTonAddress(input.address)
    if (!raw) return { ok: false, error: 'That isn’t a TON address.' }
    // Keep what was typed (friendly form) so the read-back matches what they know.
    return { ok: true, address: input.address, chain: null }
  }
  if (!isAddress(input.address)) return { ok: false, error: 'That isn’t an EVM address (0x…).' }
  const chain = CONTACT_CHAINS.find((c) => c.key === input.chain)
  if (!chain) return { ok: false, error: 'Pick a network.' }
  if (input.asset !== chain.native && !chain.tokens.includes(input.asset)) {
    return { ok: false, error: `${input.asset} isn’t sent on ${chain.name} here.` }
  }
  return { ok: true, address: input.address.toLowerCase(), chain: chain.key }
}

export async function listContacts(userId: string): Promise<ContactRow[]> {
  return db.select().from(contact).where(eq(contact.userId, userId)).orderBy(asc(contact.createdAt))
}

export async function addContact(
  userId: string,
  input: NewContact,
  address: string,
  chain: string | null,
): Promise<ContactRow> {
  const [row] = await db
    .insert(contact)
    .values({
      id: randomUUID(),
      userId,
      name: input.name,
      family: input.family,
      address,
      asset: input.asset,
      chain,
      amount: input.amount,
    })
    .returning()
  return row!
}

export async function deleteContact(userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(contact)
    .where(and(eq(contact.id, id), eq(contact.userId, userId)))
    .returning({ id: contact.id })
  return rows.length > 0
}
