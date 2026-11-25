import { Hono } from 'hono'
import { auth } from '../auth'
import { isGlassesOnline, kickGlasses } from '../gateway/glasses'
import { findGlasses, listGlasses } from '../glasses/repo'
import type { AuthedEnv } from './middleware'

export const glasses = new Hono<AuthedEnv>()

/** Every pair linked to this account: when linked, last seen, on right now. */
glasses.get('/', async (c) => {
  const rows = await listGlasses(c.get('userId'))
  return c.json({
    glasses: rows.map(({ token: _token, ...row }) => ({ ...row, online: isGlassesOnline(row.id) })),
  })
})

/** Unlink one pair: its session is revoked, and if it is on, it shows a fresh pairing code. */
glasses.delete('/:id', async (c) => {
  const row = await findGlasses(c.get('userId'), c.req.param('id'))
  if (!row) return c.json({ error: 'Those glasses aren’t linked to this account.' }, 404)
  kickGlasses(row.id)
  const ctx = await auth.$context
  await ctx.internalAdapter.deleteSession(row.token)
  return c.json({ ok: true })
})
