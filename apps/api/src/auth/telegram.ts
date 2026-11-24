import type { GenericOAuthConfig } from 'better-auth/plugins'
import { createRemoteJWKSet, jwtVerify } from 'jose'

/**
 * Log In With Telegram (OpenID Connect, oauth.telegram.org). Telegram has no
 * userinfo endpoint, so the profile comes from the id_token, which we verify
 * ourselves against Telegram's published keys before trusting any claim.
 */
const ISSUER = 'https://oauth.telegram.org'
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`))

export function telegramProvider(clientId: string, clientSecret: string): GenericOAuthConfig {
  return {
    providerId: 'telegram',
    name: 'Telegram',
    clientId,
    clientSecret,
    discoveryUrl: `${ISSUER}/.well-known/openid-configuration`,
    scopes: ['openid', 'profile'],
    pkce: true,
    getUserInfo: async (tokens) => {
      if (!tokens.idToken) return null
      const { payload } = await jwtVerify(tokens.idToken, JWKS, { issuer: ISSUER, audience: clientId })
      const sub = String(payload.sub)
      const name =
        (typeof payload.name === 'string' && payload.name) ||
        (typeof payload.preferred_username === 'string' && payload.preferred_username) ||
        'Telegram user'
      return {
        id: sub,
        name,
        image: typeof payload.picture === 'string' ? payload.picture : undefined,
        // Better Auth needs an email on every user; Telegram doesn't share one.
        email: `tg-${sub}@telegram.invalid`,
        emailVerified: false,
      }
    },
  }
}
