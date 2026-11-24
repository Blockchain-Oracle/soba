import { index, jsonb, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { user } from './auth'

export const venueEnum = pgEnum('venue', [
  'hyperliquid',
  'polymarket',
  'gram',
  'trust',
  'binance',
  'bybit',
  'okx',
  'coinbase',
  'ibkr',
])

export const modeEnum = pgEnum('mode', ['live', 'test'])

export const connectionStatusEnum = pgEnum('connection_status', ['pending', 'active', 'error', 'revoked'])

/**
 * Encrypted secrets (exchange keys, agent/session private keys). AES-256-GCM
 * with a random data key per secret, wrapped by a versioned master key that
 * never touches the database. See src/vault.ts.
 */
export const vaultSecret = pgTable('vault_secret', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  kekVersion: text('kek_version').notNull(),
  wrappedKey: text('wrapped_key').notNull(),
  iv: text('iv').notNull(),
  tag: text('tag').notNull(),
  ciphertext: text('ciphertext').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

/** One linked account at one venue, in Live or Test. */
export const connection = pgTable(
  'connection',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    venue: venueEnum('venue').notNull(),
    mode: modeEnum('mode').notNull(),
    status: connectionStatusEnum('status').notNull().default('pending'),
    /** Public account reference: wallet address, exchange account label. Never a secret. */
    accountRef: text('account_ref').notNull(),
    label: text('label'),
    secretId: text('secret_id').references(() => vaultSecret.id, { onDelete: 'set null' }),
    /** Venue-specific public details (agent address, expiry, permissions seen). */
    meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
    lastError: text('last_error'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('connection_user_idx').on(t.userId)],
)

/** Everything Sōba did for a user: orders, margin changes, connects, failures. */
export const activity = pgTable(
  'activity',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    connectionId: text('connection_id').references(() => connection.id, { onDelete: 'set null' }),
    venue: venueEnum('venue'),
    mode: modeEnum('mode'),
    kind: text('kind').notNull(),
    status: text('status').notNull(),
    summary: text('summary').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('activity_user_created_idx').on(t.userId, t.createdAt)],
)
