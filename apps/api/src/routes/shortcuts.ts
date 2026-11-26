import { DO_FOR, SHORTCUT_TEMPLATES, SHORTCUTS, ShortcutRuleSchema } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { hub } from '../gateway/hub'
import { liveFor, peekLive } from '../live/user-live'
import { shortcutEvents } from '../shortcuts/events'
import {
  createShortcut,
  deleteShortcut,
  listShortcuts,
  ShortcutLimitError,
  updateShortcut,
} from '../shortcuts/repo'
import type { AuthedEnv } from './middleware'

/**
 * Shortcuts (plan §R5.5): list, make, switch, edit, delete and test. Every
 * change reaches the engine (if it runs), the phone page, other tabs and the
 * watcher that keeps armed rules running with nothing open. Their history is
 * Activity with kind `shortcuts` (`/api/activity?kind=shortcuts`).
 */
export const shortcutRoutes = new Hono<AuthedEnv>()

async function changed(userId: string): Promise<void> {
  await peekLive(userId)
    ?.shortcutsChanged()
    .catch(() => {})
  hub.publishShortcuts(userId)
  shortcutEvents.emit('changed', userId)
}

/** The first issue in words a person can act on. */
const reason = (error: z.ZodError) => error.issues[0]?.message ?? 'That rule isn’t complete.'

shortcutRoutes.get('/', async (c) => {
  const items = await listShortcuts(c.get('userId'))
  return c.json({ items, templates: SHORTCUT_TEMPLATES, doFor: DO_FOR, max: SHORTCUTS.maxPerUser })
})

const CreateSchema = z.object({
  rule: ShortcutRuleSchema,
  source: z.enum(['template', 'website']).default('website'),
})

shortcutRoutes.post('/', async (c) => {
  const userId = c.get('userId')
  const body = CreateSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: reason(body.error) }, 400)
  try {
    const made = await createShortcut(userId, body.data.rule, body.data.source)
    await changed(userId)
    return c.json({ shortcut: made })
  } catch (error) {
    if (error instanceof ShortcutLimitError) return c.json({ error: error.message }, 400)
    throw error
  }
})

const PatchSchema = z
  .object({ on: z.boolean().optional(), rule: ShortcutRuleSchema.optional() })
  .refine((p) => p.on !== undefined || p.rule !== undefined, { message: 'Nothing to change.' })

shortcutRoutes.patch('/:id', async (c) => {
  const userId = c.get('userId')
  const body = PatchSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: reason(body.error) }, 400)
  const updated = await updateShortcut(userId, c.req.param('id'), body.data)
  if (!updated) return c.json({ error: 'That shortcut is gone.' }, 404)
  await changed(userId)
  return c.json({ shortcut: updated })
})

shortcutRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId')
  if (!(await deleteShortcut(userId, c.req.param('id'))))
    return c.json({ error: 'That shortcut is gone.' }, 404)
  await changed(userId)
  return c.json({ ok: true })
})

/** "Test on glasses": the frame it would show, marked as a test; its action sends nothing. */
shortcutRoutes.post('/:id/test', async (c) => {
  const userId = c.get('userId')
  const where = await liveFor(userId).testShortcut(c.req.param('id'))
  if (where === 'unconfirmed')
    return c.json(
      {
        error: 'Telegram hasn’t confirmed whether the test arrived. Check your bot chat. No trade was sent.',
      },
      503,
    )
  if (!where)
    return c.json(
      {
        error:
          'Nothing was sent. Open Sōba on your glasses, or check your Telegram connection and alerts, then try again.',
      },
      409,
    )
  return c.json({ where })
})
