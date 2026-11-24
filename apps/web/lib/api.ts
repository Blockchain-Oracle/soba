import { API_ORIGIN } from './config'

/** A failed API call: the server's plain-words message, and how to fix it when it knows. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly fix?: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

/** JSON calls to the Sōba API with the session cookie. Errors carry the server's message. */
export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  })
  const data = (await response.json().catch(() => ({}))) as { error?: string; fix?: string }
  if (!response.ok) {
    throw new ApiError(data.error ?? `Request failed (${response.status})`, data.fix, response.status)
  }
  return data as T
}

export interface ConnectionDto {
  id: string
  venue: string
  mode: 'live' | 'test'
  status: 'pending' | 'active' | 'error' | 'revoked'
  accountRef: string
  label: string | null
  lastError: string | null
  meta: { agentAddress?: string; validUntil?: number; ipLocked?: boolean | null; hedgeMode?: boolean }
  createdAt: string
}
