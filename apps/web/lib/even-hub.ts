/** Sōba's Even Hub identity and store page. */
export const EVEN_HUB = {
  packageId: 'trade.soba.glasses',
  storeUrl: 'https://hub.evenrealities.com/catalogue/trade.soba.glasses',
} as const

/** How often the site re-asks Even Hub whether Sōba is listed yet. */
const RECHECK_SECONDS = 600

/**
 * Whether Sōba is live in the Even Hub catalogue, from Even's own storefront
 * API (code 0 with the listing once published, 1004 "data not found" before).
 * Until Even's review publishes it, the site offers the Beta instead; the
 * badge turns into a store link by itself the first check after approval.
 */
export async function evenHubListed(): Promise<boolean> {
  try {
    const response = await fetch(
      `https://hub.evenrealities.com/api/v1/storefront/detail?package_id=${EVEN_HUB.packageId}`,
      { next: { revalidate: RECHECK_SECONDS }, signal: AbortSignal.timeout(5_000) },
    )
    if (!response.ok) return false
    const body = (await response.json()) as { code?: number; data?: unknown }
    return body.code === 0 && body.data != null
  } catch {
    return false
  }
}
