import { randomInt } from 'node:crypto'

/**
 * One-click simulator: the website mints a join code for the signed-in account
 * (a demo account or a member's), the Even Hub simulator opens the hosted
 * plugin with `?join=CODE`, and the glasses sign in as that account on their
 * first hello. Each code works once, for ten minutes; one server process, so
 * the codes live in memory.
 */
export const JOIN = {
  ttlMs: 10 * 60_000,
  /** Letters people can't confuse (no 0/O, 1/I/L). */
  alphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  length: 8,
} as const

const codes = new Map<string, { userId: string; expiresAt: number }>()

export function mintJoinCode(userId: string, now = Date.now()): { code: string; expiresAt: number } {
  for (const [code, entry] of codes) if (entry.expiresAt < now || entry.userId === userId) codes.delete(code)
  let code = ''
  for (let i = 0; i < JOIN.length; i++) code += JOIN.alphabet[randomInt(JOIN.alphabet.length)]
  const expiresAt = now + JOIN.ttlMs
  codes.set(code, { userId, expiresAt })
  return { code, expiresAt }
}

/** The account this code joins, once; null when unknown, used or expired. */
export function consumeJoinCode(code: string, now = Date.now()): string | null {
  const key = code.trim().toUpperCase()
  const entry = codes.get(key)
  codes.delete(key)
  return entry && entry.expiresAt >= now ? entry.userId : null
}
