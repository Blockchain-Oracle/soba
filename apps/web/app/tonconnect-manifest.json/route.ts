import { SITE_ORIGIN } from '@/lib/config'
import { ROUTES } from '@/lib/routes'

/** Wallets fetch this outside the browser, including behind the production proxy. */
export const dynamic = 'force-static'

export function GET(): Response {
  const origin = new URL(SITE_ORIGIN).origin
  return Response.json(
    {
      url: origin,
      name: 'Sōba',
      iconUrl: new URL('/apple-icon', origin).href,
      privacyPolicyUrl: new URL(ROUTES.privacy, origin).href,
    },
    { headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=3600' } },
  )
}
