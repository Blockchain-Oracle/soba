import { randomInt } from 'node:crypto'
import { PAIRING } from '@soba/core'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api'
import { anonymous, bearer, deviceAuthorization, emailOTP, genericOAuth, siwe } from 'better-auth/plugins'
import { db } from '../db/client'
import * as schema from '../db/schema'
import { DEMO_EMAIL, isDemoUser } from '../demo/constants'
import { env, isProduction } from '../env'
import { sendSignInCode } from '../mail'
import { guestRefused } from '../sandbox/limits'
import { isHouseEmail, isHouseUser } from '../try/house'
import { telegramProvider } from './telegram'
import { SIWE_DOMAIN, siweNonce, verifyWalletMessage, walletDisplayName } from './wallet'

/** Unambiguous characters for codes read off the glasses (no 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const USER_CODE_LENGTH = 8

function generateUserCode(): string {
  let out = ''
  for (let i = 0; i < USER_CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return out
}

const telegram =
  env.TELEGRAM_OIDC_CLIENT_ID && env.TELEGRAM_OIDC_CLIENT_SECRET
    ? telegramProvider(env.TELEGRAM_OIDC_CLIENT_ID, env.TELEGRAM_OIDC_CLIENT_SECRET)
    : null

export const auth = betterAuth({
  appName: 'Sōba',
  baseURL: env.API_ORIGIN,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  hooks: {
    // Wallet sign-in from a demo account keeps it: the anonymous plugin links guests only on
    // /sign-in, /sign-up and /callback paths, never on /siwe/verify, so this does the same there.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/siwe/verify') return
      const newSession = ctx.context.newSession
      if (!newSession) return
      const previous = await getSessionFromCtx(ctx, { disableRefresh: true }).catch(() => null)
      const guest = previous?.user as { id: string; isAnonymous?: boolean | null } | undefined
      if (!guest?.isAnonymous || guest.id === newSession.user.id) return
      const { claimDemo } = await import('../demo/claim')
      await claimDemo(guest.id, newSession.user.id)
      await ctx.context.internalAdapter.deleteUser(guest.id).catch(() => {})
    }),
    // The public demo's owner is a system user: no code is ever sent or accepted for it.
    before: createAuthMiddleware(async (ctx) => {
      // Sandbox guests: a few per visitor an hour, and a cap on everyone at once.
      if (ctx.path === '/sign-in/anonymous') {
        const forwarded = ctx.headers?.get('x-forwarded-for')?.split(',')[0]?.trim()
        const refused = await guestRefused(forwarded || 'local')
        if (refused) throw new APIError('TOO_MANY_REQUESTS', { message: refused })
      }
      const email = (ctx.body as { email?: unknown } | undefined)?.email
      if (typeof email === 'string' && email.trim().toLowerCase() === DEMO_EMAIL) {
        throw new APIError('FORBIDDEN', { message: 'That account is the public demo. Use your own email.' })
      }
      // Try's practice logins belong to system users nobody signs in as.
      if (typeof email === 'string' && isHouseEmail(email))
        throw new APIError('FORBIDDEN', { message: 'Use your own email.' })
      // Real glasses link to a real account: a visitor trying Sōba signs up first.
      if (ctx.path.startsWith('/device/approve')) {
        const session = await getSessionFromCtx(ctx).catch(() => null)
        if ((session?.user as { isAnonymous?: boolean } | undefined)?.isAnonymous)
          throw new APIError('FORBIDDEN', { message: 'Sign up to link real glasses. Your Try stays here.' })
      }
    }),
  },
  databaseHooks: {
    // Second guard: whatever the route, never a session for the demo owner.
    session: {
      create: {
        before: async (session) =>
          isDemoUser(session.userId) || isHouseUser(session.userId) ? false : undefined,
      },
    },
  },
  // Sign-up and sign-in are one action: the first sign-in with any method creates the account.
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            prompt: 'select_account',
          },
        }
      : {},
  user: {
    // Settings → Delete account: everything goes (connections, keys, history cascade).
    deleteUser: { enabled: true },
    // Wallet and Telegram users can add a real email (verified with a code).
    changeEmail: { enabled: true, updateEmailWithoutVerification: false },
  },
  account: {
    accountLinking: {
      enabled: true,
      // A wallet user has no real email, so linking Google or Telegram can't require a match.
      allowDifferentEmails: true,
      trustedProviders: ['google', 'telegram', 'siwe'],
    },
  },
  advanced: {
    // usesoba.xyz and api.usesoba.xyz share cookies in production.
    crossSubDomainCookies: env.COOKIE_DOMAIN ? { enabled: true, domain: env.COOKIE_DOMAIN } : undefined,
    useSecureCookies: isProduction,
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 10 * 60,
      sendVerificationOTP: async ({ email, otp }) => {
        await sendSignInCode(email, otp)
      },
    }),
    ...(telegram ? [genericOAuth({ config: [telegram] })] : []),
    // Sign in with a wallet (EIP-4361), on whatever network it is on.
    siwe({
      domain: SIWE_DOMAIN,
      anonymous: true,
      getNonce: siweNonce,
      verifyMessage: verifyWalletMessage,
      ensLookup: walletDisplayName,
    }),
    deviceAuthorization({
      verificationUri: `${env.WEB_ORIGIN}/link`,
      expiresIn: `${PAIRING.codeTtlMs / 60_000}m`,
      interval: `${PAIRING.pollIntervalMs / 1000}s`,
      userCodeLength: USER_CODE_LENGTH,
      generateUserCode,
      validateClient: (clientId) => clientId === PAIRING.clientId,
    }),
    // The glasses keep a session token and send it as a Bearer token.
    bearer(),
    // Sandbox guests (/sandbox): a real user with no sign-up, deleted after an hour (sandbox/cleanup).
    // Signing up from the sandbox keeps the shortcuts they made; the guest itself is then deleted.
    anonymous({
      emailDomainName: 'guest.soba.invalid',
      generateName: () => 'Guest',
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        // The demo account moves to the new account; the guest is deleted next (by the plugin).
        // Loaded late: the engine imports a lot.
        const { claimDemo } = await import('../demo/claim')
        await claimDemo(anonymousUser.user.id, newUser.user.id)
      },
    }),
  ],
})

export const telegramLoginEnabled = Boolean(telegram)
export const googleLoginEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
