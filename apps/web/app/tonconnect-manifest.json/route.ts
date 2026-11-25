/**
 * The TON Connect manifest: what a TON wallet shows when Sōba asks to connect
 * (name and icon), read from wherever the site runs. The icon must be a PNG
 * (wallets don't take SVG); /apple-icon is the 180×180 one.
 */
export function GET(request: Request): Response {
  const origin = new URL(request.url).origin
  return Response.json(
    {
      url: origin,
      name: 'Sōba',
      iconUrl: `${origin}/apple-icon`,
      termsOfUseUrl: `${origin}/#safety`,
      privacyPolicyUrl: `${origin}/#safety`,
    },
    { headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=3600' } },
  )
}
