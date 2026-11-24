import { SOCKET } from '@soba/core'

/**
 * Build-time config. Only public values belong here: the API origin is not a
 * secret, and no key ever ships in the .ehpk.
 */
const apiOrigin = (import.meta.env.VITE_API_ORIGIN as string | undefined) ?? 'http://localhost:8787'

export const config = {
  apiOrigin,
  socketUrl: `${apiOrigin.replace(/^http/, 'ws')}${SOCKET.path}`,
  appVersion: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '0.1.0',
} as const
