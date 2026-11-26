import { SOCKET } from '@soba/core'
import manifest from '../app.json'

/**
 * Build-time config. Only public values belong here: the API origin is not a
 * secret, and no key ever ships in the .ehpk.
 */
const apiOrigin = (import.meta.env.VITE_API_ORIGIN as string | undefined) ?? 'http://localhost:8787'
/** The website, for everything the glasses can't do. `pnpm pack` sets the production one. */
const webOrigin = (import.meta.env.VITE_WEB_ORIGIN as string | undefined) ?? 'http://localhost:3210'

export const config = {
  apiOrigin,
  webOrigin,
  socketUrl: `${apiOrigin.replace(/^http/, 'ws')}${SOCKET.path}`,
  appVersion: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? manifest.version,
} as const
