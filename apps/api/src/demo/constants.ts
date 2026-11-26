/**
 * The public demo: a system user whose read-only connections watch real,
 * public accounts. Nobody can sign in as it (see auth), it holds no keys, and
 * its engine refuses every action.
 */
export const DEMO_USER_ID = 'soba-demo'
export const DEMO_EMAIL = 'demo@demo.usesoba.invalid'

export function isDemoUser(userId: string): boolean {
  return userId === DEMO_USER_ID
}

/** Limits for the public demo's routes (no sign-in, so per visitor IP). */
export const DEMO_LIMITS = {
  requestsPerMinute: 60,
  socketsPerIp: 4,
  /** Everyone sees the same history; one read serves all visitors this long. */
  historyCacheMs: 60_000,
  /** Questions to the demo's Ask Sōba, across every visitor, per hour (the reader costs money). */
  askPerHour: 200,
} as const
