import { HttpRequestError, TransportError } from '@nktkas/hyperliquid'
import { InvalidNonce, NetworkError } from 'ccxt'

/**
 * No answer reached Sōba: a dropped connection, a timeout, the app's server
 * failing. The order may still have gone through, so this is never "failed";
 * the money flow checks the account instead (`41-money-flow.md`, Unknown).
 * A refusal the app did send back (a 4xx, a bad nonce) is an answer.
 */
export function noAnswer(error: unknown): boolean {
  if (error instanceof HttpRequestError) return !error.response || error.response.status >= 500
  if (error instanceof TransportError) return true
  if (error instanceof NetworkError) return !(error instanceof InvalidNonce)
  const e = error as { name?: string; message?: string } | null
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError') return true
  return /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|timed out/i.test(
    String(e?.message ?? error),
  )
}
