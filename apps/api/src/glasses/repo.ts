import { and, desc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { glassesLink, session } from '../db/schema'

/** Record (or refresh) a linked pair: called when pairing finishes and on every hello. */
export async function touchGlasses(sessionId: string, userId: string): Promise<void> {
  await db
    .insert(glassesLink)
    .values({ sessionId, userId })
    .onConflictDoUpdate({ target: glassesLink.sessionId, set: { lastSeenAt: new Date() } })
}

export async function listGlasses(userId: string) {
  return db
    .select({
      id: glassesLink.sessionId,
      label: glassesLink.label,
      linkedAt: glassesLink.linkedAt,
      lastSeenAt: glassesLink.lastSeenAt,
      expiresAt: session.expiresAt,
      token: session.token,
    })
    .from(glassesLink)
    .innerJoin(session, eq(session.id, glassesLink.sessionId))
    .where(eq(glassesLink.userId, userId))
    .orderBy(desc(glassesLink.lastSeenAt))
}

export async function findGlasses(userId: string, sessionId: string) {
  const [row] = await db
    .select({ id: glassesLink.sessionId, token: session.token })
    .from(glassesLink)
    .innerJoin(session, eq(session.id, glassesLink.sessionId))
    .where(and(eq(glassesLink.userId, userId), eq(glassesLink.sessionId, sessionId)))
    .limit(1)
  return row ?? null
}
