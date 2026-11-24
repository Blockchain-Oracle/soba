import { randomInt } from 'node:crypto'
import { PAIRING } from '@soba/core'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { bearer, deviceAuthorization, emailOTP, genericOAuth } from 'better-auth/plugins'
import { db } from '../db/client'
import * as schema from '../db/schema'
import { env, isProduction } from '../env'
import { sendSignInCode } from '../mail'
import { telegramProvider } from './telegram'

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
    deviceAuthorization({
      verificationUri: `${env.WEB_ORIGIN}/link`,
      expiresIn: '10m',
      interval: `${PAIRING.pollIntervalMs / 1000}s`,
      userCodeLength: USER_CODE_LENGTH,
      generateUserCode,
      validateClient: (clientId) => clientId === PAIRING.clientId,
    }),
    // The glasses keep a session token and send it as a Bearer token.
    bearer(),
  ],
})

export type Auth = typeof auth
export const telegramLoginEnabled = Boolean(telegram)
