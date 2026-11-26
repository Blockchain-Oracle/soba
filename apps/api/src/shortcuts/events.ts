import { EventEmitter } from 'node:events'

/**
 * "A user's shortcuts changed" (made, switched, deleted, or a once-only one
 * switching itself off). The watcher listens, so the engine, the routes and
 * the glasses gateway never import each other to keep it current.
 */
export const shortcutEvents = new EventEmitter<{ changed: [userId: string] }>()
