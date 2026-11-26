import { isDemoUser } from '../demo/constants'
import { liveFor } from '../live/user-live'
import { shortcutEvents } from './events'
import { listShortcuts, usersWithArmedShortcuts } from './repo'

/**
 * Keeps shortcuts running with nothing open (plan §R5.5: "a shortcut fires on
 * the train"). Every user with at least one armed shortcut holds their engine
 * awake at background priority, so their apps keep streaming and the rules keep
 * being checked; a proposal then goes to the glasses if they're on, else to
 * Telegram. Without this, rules slept 60 s after the last glasses or tab closed.
 *
 * Started at boot, refreshed whenever a user's shortcuts change, and resynced
 * every few minutes in case the database changed underneath.
 */

const RESYNC_MS = 10 * 60_000
const holds = new Map<string, () => void>()

async function refresh(userId: string): Promise<void> {
  if (isDemoUser(userId)) return
  const armed = (await listShortcuts(userId).catch(() => [])).some((s) => s.on)
  const held = holds.get(userId)
  if (armed && !held) {
    holds.set(userId, liveFor(userId).hold())
  } else if (!armed && held) {
    held()
    holds.delete(userId)
  }
}

async function resync(): Promise<void> {
  const armed = new Set(await usersWithArmedShortcuts().catch(() => [] as string[]))
  for (const userId of armed) if (!holds.has(userId)) await refresh(userId)
  for (const userId of [...holds.keys()]) if (!armed.has(userId)) await refresh(userId)
  console.info(`[shortcuts] watching ${holds.size} user${holds.size === 1 ? '' : 's'} with nothing open`)
}

export function startShortcutWatcher(): void {
  shortcutEvents.on('changed', (userId) => void refresh(userId))
  void resync()
  setInterval(() => void resync(), RESYNC_MS)
}

/** How many users' rules run with nothing open (for the health route and logs). */
export function watchedUsers(): number {
  return holds.size
}
