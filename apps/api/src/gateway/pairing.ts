import { PAIRING } from '@soba/core'
import { APIError } from 'better-auth/api'
import { auth } from '../auth'

/**
 * Glasses linking with the OAuth device flow (RFC 8628) via Better Auth.
 * The server talks to Better Auth on the plugin's behalf, so the plugin only
 * shows the code and receives a session token over its existing socket.
 */

const GRANT = 'urn:ietf:params:oauth:grant-type:device_code' as const

export interface PairingCode {
  deviceCode: string
  userCode: string
  verifyUrl: string
  expiresAt: number
  intervalMs: number
}

export async function startPairing(): Promise<PairingCode> {
  const res = await auth.api.deviceCode({ body: { client_id: PAIRING.clientId } })
  return {
    deviceCode: res.device_code,
    userCode: res.user_code,
    verifyUrl: res.verification_uri_complete ?? res.verification_uri,
    expiresAt: Date.now() + res.expires_in * 1000,
    intervalMs: Math.max(PAIRING.pollIntervalMs, (res.interval ?? 0) * 1000),
  }
}

export type PollResult =
  | { status: 'pending' }
  | { status: 'slow_down' }
  | { status: 'approved'; token: string }
  | { status: 'expired' }
  | { status: 'denied' }

export async function pollPairing(deviceCode: string): Promise<PollResult> {
  try {
    const res = await auth.api.deviceToken({
      body: { grant_type: GRANT, device_code: deviceCode, client_id: PAIRING.clientId },
    })
    return { status: 'approved', token: res.access_token }
  } catch (error) {
    const code = errorCode(error)
    if (code === 'authorization_pending') return { status: 'pending' }
    if (code === 'slow_down') return { status: 'slow_down' }
    if (code === 'access_denied') return { status: 'denied' }
    return { status: 'expired' }
  }
}

function errorCode(error: unknown): string | undefined {
  if (error instanceof APIError) {
    const body = error.body as { error?: string } | undefined
    return body?.error
  }
  return undefined
}

/** Resolve a stored glasses token to its user, or null if it is no longer valid. */
export async function sessionFromToken(token: string) {
  const session = await auth.api.getSession({
    headers: new Headers({ Authorization: `Bearer ${token}` }),
  })
  return session ?? null
}
