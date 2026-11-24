import { env } from '../env'

let detected: Promise<string[]> | null = null

/**
 * The public IPv4 address(es) Sōba's server calls exchanges from. Users lock
 * their exchange keys to these. Production sets EGRESS_IPS; development asks a
 * public echo service once (no user data is sent).
 */
export function egressIps(): Promise<string[]> {
  if (env.EGRESS_IPS) {
    return Promise.resolve(
      env.EGRESS_IPS.split(',')
        .map((ip) => ip.trim())
        .filter(Boolean),
    )
  }
  detected ??= fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(5_000) })
    .then((res) => res.json() as Promise<{ ip?: string }>)
    .then((body) => (body.ip ? [body.ip] : []))
    .catch(() => {
      detected = null
      return []
    })
  return detected
}
