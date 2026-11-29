import { z } from 'zod'

/**
 * Environment contract for the API. Values that later stages need (exchange
 * vault key, OpenAI, ElevenLabs, Reown, Polymarket builder) are added here as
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
  /** Production: the bot gets updates by webhook at /api/telegram-webhook with this secret. Unset: long polling (development). */
  TELEGRAM_WEBHOOK_SECRET: optional,
  /** OpenAI reads Telegram trading calls into tickets, and spoken commands into questions, actions and alerts. */
  OPENAI_API_KEY: optional,
  /** ElevenLabs realtime speech-to-text: hold to talk on the glasses. Without it, voice is off. */
  ELEVENLABS_API_KEY: optional,
  /** Log In With Telegram (OIDC), from @BotFather → Bot Settings → Login Widget. */
  TELEGRAM_OIDC_CLIENT_ID: optional,
  TELEGRAM_OIDC_CLIENT_SECRET: optional,
  /** Sign in with Google (Google Cloud console → Credentials → OAuth client, type Web). */
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  /** Email codes. Without a provider key, codes are printed to the server log (development only). */
  RESEND_API_KEY: optional,
  EMAIL_FROM: z.string().default('Sōba <sign-in@usesoba.xyz>'),
  /** Where Beta requests from usesoba.xyz/get are emailed (the Even Hub app owner adds them as testers). */
  BETA_INBOX: optional,
  /**
   * The server's public IPv4 address(es), comma-separated, shown to users so
   * they can lock exchange keys to Sōba. If unset it is detected at runtime.
   */
  EGRESS_IPS: optional,
  /**
   * Polymarket Builder credentials (polymarket.com → Settings → Builders). They
   * sign Relayer calls such as authorising a user's session key; without them
   * Polymarket connections are read-only. The builder code attributes orders.
   */
  POLYMARKET_BUILDER_API_KEY: optional,
  POLYMARKET_BUILDER_SECRET: optional,
  POLYMARKET_BUILDER_PASSPHRASE: optional,
  POLYMARKET_BUILDER_CODE: optional,
  /**
   * The public WalletConnect project id (dashboard.reown.com), the same one the
   * website uses. The server holds Trust Wallet sessions with it; without it
   * Trust can't be connected.
   */
  REOWN_PROJECT_ID: optional,
  /**
   * Nansen (docs.nansen.ai): profit and loss on EVM wallets, a market card per
   * coin, and alerts when money moves in or out of a connected wallet. Without
   * it those are off.
   */
  NANSEN_API_KEY: optional,
  /** Signs Nansen's webhook deliveries (HMAC-SHA256 in X-Nansen-Signature); 16–512 characters. */
  NANSEN_WEBHOOK_SECRET: optional,
  /**
   * The public https origin Nansen posts wallet alerts to (<origin>/api/nansen-webhook).
   * Defaults to API_ORIGIN when that is https; local development uses a tunnel.
   */
  NANSEN_WEBHOOK_ORIGIN: optional,
  /** Optional free toncenter key: lifts TON reads from 1 to 10 a second. */
  TONCENTER_API_KEY: optional,
  /** Uniswap API (developers.uniswap.org): builds EVM wallet swaps. Free; swaps are off without it. */
  UNISWAP_API_KEY: optional,
  /**
   * Where TON wallets read Sōba's name and icon. Defaults to the website's own
   * /tonconnect-manifest.json; a phone can't reach localhost, so local tests
   * with a real wallet point this at a public copy.
   */
  TONCONNECT_MANIFEST_URL: optional,
  /**
   * The public demo's read-only accounts (public addresses, not secrets). Empty
   * turns that app off in the demo. Defaults: accounts verified 2026-11-24 to
   * hold open positions, with history.
   */
  DEMO_HYPERLIQUID: z
    .string()
    .regex(/^(0x[a-fA-F0-9]{40})?$/)
    .default('0xfb1898bb5955fdd11704e397104c6a0e0725eb17')
    .transform((v) => v.toLowerCase()),
  DEMO_POLYMARKET: z
    .string()
    .regex(/^(0x[a-fA-F0-9]{40})?$/)
    .default('0x3a8aa345d5db7ec5138298c8c4f4540259be7699')
    .transform((v) => v.toLowerCase()),
  /**
   * Try: the practice logins Sōba lends visitors,
   * as JSON, Coolify secrets only, never logged or returned by any route.
   * TRY_BINANCE_DEMO is one shared login ({apiKey, secret}); TRY_BYBIT_DEMO and
   * TRY_OKX_DEMO are one login per seat ([{apiKey, secret, passphrase?}]);
   * TRY_HL_WALLETS is one Hyperliquid Testnet wallet key per seat (["0x…"]).
   */
  TRY_BINANCE_DEMO: optional,
  TRY_BYBIT_DEMO: optional,
  TRY_OKX_DEMO: optional,
  TRY_HL_WALLETS: optional,
  /**
   * The house Hyperliquid Testnet wallet that funds every demo account's own
   * wallet (a hex private key). Coolify secret only, never logged or returned.
   */
  TRY_HL_FUNDER: z
    .string()
    .regex(/^(0x)?[a-fA-F0-9]{64}$/)
    .optional(),
  /**
   * The house wallet that gives each demo account's Sōba demo wallet its test
   * ETH (Arbitrum Sepolia, and Sepolia when it holds some): a hex private key.
   * Coolify secret only, never logged or returned.
   */
  TRY_EVM_FUNDER: z
    .string()
    .regex(/^(0x)?[a-fA-F0-9]{64}$/)
    .optional(),
  /** The house TON testnet wallet (v4) that gives each demo wallet its test TON: 24 words. */
  TRY_TON_FUNDER: z
    .string()
    .refine((words) => words.trim().split(/\s+/).length === 24, 'TRY_TON_FUNDER is 24 words')
    .optional(),
  /** 32 random bytes, base64. Wraps every user secret. Production: Coolify secret, never in the repo. */
  VAULT_MASTER_KEY: z.string().default('ZGV2LW9ubHktdmF1bHQta2V5LWRvLW5vdC11c2UtISE='),
})

export type Env = z.infer<typeof EnvSchema>

const parsed = EnvSchema.safeParse(process.env)
if (!parsed.success) {
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))]
  throw new Error(`Check the API environment settings: ${fields.join(', ')}`)
}
export const env: Env = parsed.data
export const isProduction = env.NODE_ENV === 'production'

if (isProduction) {
  const missing = Object.keys(EnvSchema.shape).filter((key) => !process.env[key])
  if (missing.length) console.warn(`[config] Unset environment settings: ${missing.join(', ')}`)

  const required = ['DATABASE_URL', 'API_ORIGIN', 'WEB_ORIGIN', 'BETTER_AUTH_SECRET', 'VAULT_MASTER_KEY']
  const invalid = new Set(required.filter((key) => !process.env[key]))
  if (env.BETTER_AUTH_SECRET.startsWith('dev-only')) invalid.add('BETTER_AUTH_SECRET')
  if (
    env.VAULT_MASTER_KEY === 'ZGV2LW9ubHktdmF1bHQta2V5LWRvLW5vdC11c2UtISE=' ||
    Buffer.from(env.VAULT_MASTER_KEY, 'base64').length !== 32
  )
    invalid.add('VAULT_MASTER_KEY')
  if (env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_WEBHOOK_SECRET) invalid.add('TELEGRAM_WEBHOOK_SECRET')
  if (env.TELEGRAM_WEBHOOK_SECRET && !/^[A-Za-z0-9_-]{1,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET)) {
    invalid.add('TELEGRAM_WEBHOOK_SECRET')
  }
  if (invalid.size) throw new Error(`Set production values for: ${[...invalid].join(', ')}`)
}
