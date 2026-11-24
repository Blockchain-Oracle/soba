import { z } from 'zod'

/**
 * Environment contract for the API. Values that later stages need (exchange
 * vault key, Claude, ElevenLabs, Reown, Polymarket builder) are added here as
 * their stage lands; nothing reads process.env directly.
 */
const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  /** This API's public origin (Better Auth base URL). */
  API_ORIGIN: z.url().default('http://localhost:8787'),
  /** Public origin of the website, where users link glasses and connect accounts. */
  WEB_ORIGIN: z.url().default('http://localhost:3210'),
  /** Short form shown on the glasses ("link at usesoba.xyz"). */
  WEB_DISPLAY_HOST: z.string().default('localhost:3210'),
  DATABASE_URL: z.string().default('postgres://soba:soba@localhost:55432/soba'),
  /** Signs sessions. Production: a long random value from Coolify secrets. */
  BETTER_AUTH_SECRET: z.string().min(32).default('dev-only-secret-change-me-in-production-0123456789'),
  /** Shared parent domain for cookies in production, e.g. "usesoba.xyz". */
  COOKIE_DOMAIN: optional,
  /** The Sōba Telegram bot (@soba1_bot), from @BotFather. Calls, receipts and account linking. */
  TELEGRAM_BOT_TOKEN: optional,
  /** Log In With Telegram (OIDC), from @BotFather → Bot Settings → Login Widget. */
  TELEGRAM_OIDC_CLIENT_ID: optional,
  TELEGRAM_OIDC_CLIENT_SECRET: optional,
  /** Email codes. Without a provider key, codes are printed to the server log (development only). */
  RESEND_API_KEY: optional,
  EMAIL_FROM: z.string().default('Sōba <sign-in@usesoba.xyz>'),
  /**
   * The server's public IPv4 address(es), comma-separated, shown to users so
   * they can lock exchange keys to Sōba. If unset it is detected at runtime.
   */
  EGRESS_IPS: optional,
  /** 32 random bytes, base64. Wraps every user secret. Production: Coolify secret, never in the repo. */
  VAULT_MASTER_KEY: z.string().default('ZGV2LW9ubHktdmF1bHQta2V5LWRvLW5vdC11c2UtISE='),
})

export type Env = z.infer<typeof EnvSchema>

export const env: Env = EnvSchema.parse(process.env)

export const isProduction = env.NODE_ENV === 'production'

if (isProduction && env.BETTER_AUTH_SECRET.startsWith('dev-only')) {
  throw new Error('BETTER_AUTH_SECRET must be set in production')
}

if (isProduction && env.VAULT_MASTER_KEY === 'ZGV2LW9ubHktdmF1bHQta2V5LWRvLW5vdC11c2UtISE=') {
  throw new Error('VAULT_MASTER_KEY must be set in production')
}
