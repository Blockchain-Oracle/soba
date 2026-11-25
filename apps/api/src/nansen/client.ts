import { NANSEN } from '@soba/core'
import { env } from '../env'
import { USER_AGENT } from '../net/user-agent'

/**
 * Nansen's REST API (api.nansen.ai/api/v1, key in the `apikey` header). Every
 * data call costs credits (1 for the ones Sōba uses), so answers are cached by
 * the caller's key, identical calls in flight are merged, and the server stops
 * spending once the day's budget is used. Smart Alerts calls are free.
 */

const BASE = 'https://api.nansen.ai/api/v1'

export function nansenAvailable(): boolean {
  return Boolean(env.NANSEN_API_KEY)
}

export type NansenFailure = 'unset' | 'budget' | 'quota' | 'busy' | 'refused' | 'failed'
export type NansenResult<T> = { ok: true; value: T } | { ok: false; failure: NansenFailure }

/** Credits spent today (UTC), so a busy day can't drain the account. */
const spend = { day: '', credits: 0 }
const today = () => new Date().toISOString().slice(0, 10)
function budgetLeft(): boolean {
  if (spend.day !== today()) {
    spend.day = today()
    spend.credits = 0
  }
  return spend.credits < NANSEN.dailyCreditBudget
}

let warnedLow = false

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<NansenResult<T>> {
  if (!env.NANSEN_API_KEY) return { ok: false, failure: 'unset' }
  try {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        apikey: env.NANSEN_API_KEY,
        'content-type': 'application/json',
        'user-agent': USER_AGENT,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(NANSEN.timeoutMs),
    })
    const cost = Number(response.headers.get('x-nansen-credits-cost') ?? 0)
    if (Number.isFinite(cost)) spend.credits += cost
    // Free calls (Smart Alerts) report 0 remaining; only a paid call's figure means anything.
    const remaining = cost > 0 ? Number(response.headers.get('x-nansen-credits-remaining')) : Number.NaN
    if (Number.isFinite(remaining) && remaining < NANSEN.dailyCreditBudget && !warnedLow) {
      warnedLow = true
      console.warn(`[nansen] ${remaining} credits left on the account (app.nansen.ai → billing)`)
    }
    if (response.ok) {
      const text = await response.text()
      return { ok: true, value: (text ? JSON.parse(text) : null) as T }
    }
    const detail = (await response.text().catch(() => '')).slice(0, 200)
    if (response.status === 401 || response.status === 403) {
      console.warn(`[nansen] the key was refused (${response.status})`)
      return { ok: false, failure: 'unset' }
    }
    if (response.status === 402 || /credit|insufficient/i.test(detail)) {
      console.warn('[nansen] the account is out of credits')
      return { ok: false, failure: 'quota' }
    }
    if (response.status === 429 || response.status >= 500) return { ok: false, failure: 'busy' }
    console.warn(`[nansen] ${method} ${path} → ${response.status} ${detail}`)
    return { ok: false, failure: 'refused' }
  } catch (error) {
    console.warn(`[nansen] ${method} ${path} failed: ${String(error).slice(0, 120)}`)
    return { ok: false, failure: 'busy' }
  }
}

/** Cached answers by key, and calls in flight, so many viewers cost one credit. */
const cache = new Map<string, { at: number; ttlMs: number; value: unknown }>()
const inFlight = new Map<string, Promise<NansenResult<unknown>>>()

/**
 * A credit-costing read, cached for `ttlMs` under `key`. Failures aren't
 * cached (the next read tries again), except that a spent budget waits for
 * tomorrow.
 */
export async function nansenRead<T>(
  key: string,
  ttlMs: number,
  path: string,
  body: unknown,
): Promise<NansenResult<T>> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < hit.ttlMs) return { ok: true, value: hit.value as T }
  const running = inFlight.get(key)
  if (running) return running as Promise<NansenResult<T>>
  if (!budgetLeft()) return { ok: false, failure: 'budget' }
  const call = request<T>('POST', path, body).then((result) => {
    inFlight.delete(key)
    if (result.ok) cache.set(key, { at: Date.now(), ttlMs, value: result.value })
    return result
  })
  inFlight.set(key, call)
  return call
}

/** The cached answer only, and when it was read, without spending anything (for building cards). */
export function nansenCached<T>(key: string): { value: T; at: number } | null {
  const hit = cache.get(key)
  return hit && Date.now() - hit.at < hit.ttlMs ? { value: hit.value as T, at: hit.at } : null
}

/** Smart Alerts management: free, never cached. */
export function nansenAlerts<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) {
  return request<T>(method, path, body)
}
