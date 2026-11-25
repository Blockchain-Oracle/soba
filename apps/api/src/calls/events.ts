import { EventEmitter } from 'node:events'

/**
 * "This user's calls changed" (one arrived, was copied, ignored, expired or hit
 * its target), so their live engine can refresh the glasses deck. Kept apart so
 * the calls code and the live engine don't import each other.
 */
interface CallEvents {
  changed: [{ userId: string; arrived?: string }]
}

export const callEvents = new EventEmitter<CallEvents>()
