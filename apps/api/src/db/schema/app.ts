import { sql } from 'drizzle-orm'
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { session, user } from './auth'

export const venueEnum = pgEnum('venue', [
  'hyperliquid',
  'polymarket',
  'gram',
  'trust',
  'binance',
  'bybit',
  'okx',
  'coinbase',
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
  (t) => [
    index('connection_user_idx').on(t.userId),
    // One Live and one Practice login per app: connecting again replaces it.
    uniqueIndex('connection_slot_idx')
      .on(t.userId, t.venue, t.mode)
      .where(sql`status in ('active', 'error')`),
  ],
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

/** Settings that follow a user to every device. */
export const userSettings = pgTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  /** Live or Practice: what the website and the glasses show. */
  viewMode: modeEnum('view_mode').notNull().default('live'),
  /** Alert rules and action sizes (`GlassesSettings`); missing fields fall back to defaults. */
  glasses: jsonb('glasses').$type<Record<string, unknown>>().notNull().default({}),
  /** Alerts stay off the lens until then (they still land in Activity). */
  alertsMutedUntil: timestamp('alerts_muted_until'),
  /** When the starter shortcuts were made from the alert settings (once per user). */
  shortcutsSeededAt: timestamp('shortcuts_seeded_at'),
  updatedAt: timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

/**
 * An app's value over time. Exchanges offer no history, so Sōba records it:
 * every 5 minutes while data flows, hourly otherwise. Venues that do offer
 * history (Hyperliquid, Polymarket) are merged in when it is read.
 */
export const valueSnapshot = pgTable(
  'value_snapshot',
  {
    connectionId: text('connection_id')
      .notNull()
      .references(() => connection.id, { onDelete: 'cascade' }),
    at: timestamp('at').notNull(),
    valueUsd: doublePrecision('value_usd'),
    /** Open (unrealised) PnL at that moment. */
    pnlUsd: doublePrecision('pnl_usd').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.connectionId, t.at] })],
)

/**
 * A pair of glasses linked to a user: each pair holds its own session (from
 * the device-code pairing), so unlinking one revokes only that pair.
 */
export const glassesLink = pgTable(
  'glasses_link',
  {
    sessionId: text('session_id')
      .primaryKey()
      .references(() => session.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    label: text('label').notNull().default('Even G2'),
    linkedAt: timestamp('linked_at').notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at').notNull().defaultNow(),
  },
  (t) => [index('glasses_link_user_idx').on(t.userId)],
)

/**
 * Wallet protocol sessions held by the server (TON Connect, WalletConnect), so
 * a tap on the glasses can reach the phone's wallet with no browser open. They
 * hold only the dApp side's session keys, never a wallet key; each value is
 * sealed with the vault's master key and bound to its namespace and key.
 */
export const walletKv = pgTable(
  'wallet_kv',
  {
    /** `ton:<connectionId>` or `wc` (the one WalletConnect client). */
    namespace: text('namespace').notNull(),
    key: text('key').notNull(),
    value: text('value').notNull(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.namespace, t.key] })],
)

export const walletFamilyEnum = pgEnum('wallet_family', ['ton', 'evm'])

/**
 * Someone a user sends to from the glasses, with the preset they send:
 * "Alice: 1 TON" or "Bob: 10 USDC on Base". The glasses only ever offer these.
 */
export const contact = pgTable(
  'contact',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    family: walletFamilyEnum('family').notNull(),
    address: text('address').notNull(),
    /** What the preset sends: "TON", "USDT", "ETH", "USDC"… */
    asset: text('asset').notNull(),
    /** EVM only: the chain the preset sends on ("base", "arbitrum"…). */
    chain: text('chain'),
    amount: doublePrecision('amount').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('contact_user_idx').on(t.userId)],
)

export const watchKindEnum = pgEnum('watch_kind', ['coin', 'market'])

/**
 * Something a user follows without holding it: a coin (Hyperliquid prices) or
 * a prediction-market outcome (Polymarket odds). The glasses show these as
 * watch cards; price alerts hang off them.
 */
export const watchItem = pgTable(
  'watch_item',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: watchKindEnum('kind').notNull(),
    /** Coin symbol ("BTC") or the outcome's token id. */
    ref: text('ref').notNull(),
    /** Markets only: the outcome ("Yes"), question, page, icon and end. */
    outcome: text('outcome'),
    title: text('title'),
    url: text('url'),
    icon: text('icon'),
    endsAt: timestamp('ends_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('watch_item_ref_idx').on(t.userId, t.kind, t.ref)],
)

export const alertDirectionEnum = pgEnum('alert_direction', ['above', 'below'])

/** A one-time price alert on a watched item; it fires once and waits to be turned back on. */
export const priceAlert = pgTable(
  'price_alert',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    watchItemId: text('watch_item_id')
      .notNull()
      .references(() => watchItem.id, { onDelete: 'cascade' }),
    direction: alertDirectionEnum('direction').notNull(),
    /** Coins: USD. Markets: the outcome's price (0–1). */
    value: doublePrecision('value').notNull(),
    firedAt: timestamp('fired_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('price_alert_item_idx').on(t.watchItemId)],
)

/**
 * A shortcut: When ⟨condition⟩ → Do ⟨action⟩, watched on the
 * server with nothing open. `rule` is `{ when, do, repeat, cooldownMin }`
 * (`ShortcutRule` in @soba/core, checked on every read and write). Its history
 * is Activity rows of kind `shortcut`.
 */
export const shortcut = pgTable(
  'shortcut',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    rule: jsonb('rule').$type<Record<string, unknown>>().notNull(),
    on: boolean('on').notNull().default(true),
    /** starter · template · website · voice · phone */
    source: text('source').notNull(),
    firedAt: timestamp('fired_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('shortcut_user_idx').on(t.userId)],
)

/**
 * A Telegram account linked to a Sōba user (deep link `?start=<code>` or Log
 * In With Telegram). The bot talks to them in this private chat.
 */
export const telegramLink = pgTable('telegram_link', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  telegramUserId: text('telegram_user_id').notNull().unique(),
  chatId: text('chat_id').notNull(),
  username: text('username'),
  name: text('name').notNull(),
  /** When they agreed that calls they send are read by OpenAI; null until then. */
  consentAt: timestamp('consent_at'),
  /** Trade receipts and fills, alerts, and a daily summary in Telegram. */
  receipts: boolean('receipts').notNull().default(true),
  alerts: boolean('alerts').notNull().default(true),
  dailySummary: boolean('daily_summary').notNull().default(false),
  summaryHour: integer('summary_hour').notNull().default(20),
  timeZone: text('time_zone'),
  lastSummaryOn: text('last_summary_on'),
  linkedAt: timestamp('linked_at').notNull().defaultNow(),
})

/** One-time codes behind `t.me/<bot>?start=<code>`: short-lived, used once. */
export const telegramLinkCode = pgTable('telegram_link_code', {
  code: text('code').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at').notNull(),
})

export const callSourceKindEnum = pgEnum('call_source_kind', ['channel', 'group', 'user', 'hidden'])

/**
 * Where calls come from: a channel or group (by its Telegram chat id), or a
 * person a call was forwarded from. A channel that added the bot as an admin
 * sends every post; people who follow it get its calls.
 */
export const callSource = pgTable('call_source', {
  /** Telegram chat id (channel, group), `user:<id>`, or `hidden:<name>`. */
  id: text('id').primaryKey(),
  kind: callSourceKindEnum('kind').notNull(),
  title: text('title').notNull(),
  username: text('username'),
  /** The bot is an admin there and receives every post. */
  botAdmin: boolean('bot_admin').notNull().default(false),
  addedBy: text('added_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

/** People who get a channel's calls on their glasses (the channel's owner follows it on adding the bot). */
export const callFollow = pgTable(
  'call_follow',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sourceId: text('source_id')
      .notNull()
      .references(() => callSource.id, { onDelete: 'cascade' }),
    /** Muted: its calls are read and scored, but nothing reaches the glasses or the chat. */
    muted: boolean('muted').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sourceId] })],
)

export const callStatusEnum = pgEnum('call_status', ['armed', 'copied', 'ignored', 'expired'])
export const callOutcomeEnum = pgEnum('call_outcome', ['open', 'tp1', 'stop', 'expired', 'untracked'])
export const callViaEnum = pgEnum('call_via', ['forward', 'direct', 'guest', 'channel'])

/**
 * A trading call read into a ticket, for one user. Only the parsed fields are
 * kept, never the message itself. `botChatId`/`botMessageId` is the bot's
 * status message, edited in place as the call moves (armed, filled, target hit).
 */
export const tradeCall = pgTable(
  'trade_call',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sourceId: text('source_id').references(() => callSource.id, { onDelete: 'set null' }),
    sourceTitle: text('source_title').notNull(),
    via: callViaEnum('via').notNull(),
    symbol: text('symbol').notNull(),
    side: text('side').$type<'long' | 'short'>().notNull(),
    leverage: doublePrecision('leverage'),
    entryLow: doublePrecision('entry_low'),
    entryHigh: doublePrecision('entry_high'),
    stop: doublePrecision('stop'),
    targets: jsonb('targets').$type<number[]>().notNull().default([]),
    priceAtCall: doublePrecision('price_at_call'),
    status: callStatusEnum('status').notNull().default('armed'),
    outcome: callOutcomeEnum('outcome').notNull().default('open'),
    outcomeAt: timestamp('outcome_at'),
    botChatId: text('bot_chat_id'),
    botMessageId: integer('bot_message_id'),
    copyConnectionId: text('copy_connection_id').references(() => connection.id, { onDelete: 'set null' }),
    copyVenue: venueEnum('copy_venue'),
    copyMode: modeEnum('copy_mode'),
    copyRef: text('copy_ref'),
    copyFillPrice: doublePrecision('copy_fill_price'),
    copySize: doublePrecision('copy_size'),
    /** When the copied trade's result card went out: one per copy. */
    resultAt: timestamp('result_at'),
    /** When the call was first posted (the forward's original date), for "old forward" checks. */
    postedAt: timestamp('posted_at').notNull(),
    receivedAt: timestamp('received_at').notNull().defaultNow(),
  },
  (t) => [
    index('trade_call_user_idx').on(t.userId, t.receivedAt),
    index('trade_call_open_idx').on(t.outcome),
  ],
)

/**
 * A demo account's own Hyperliquid Testnet wallet, funded by Sōba's house
 * wallet: one row per user, so a retry never funds twice. `funding` until the
 * grant lands and the trading agent is approved, then `ready`; `returning`
 * while its money goes back to the house when the demo ends.
 */
/**
 * The Sōba demo wallet: an EVM address (Arbitrum Sepolia, Sepolia) and a TON
 * testnet address Sōba made for a demo account. Their keys stay in the vault
 * here, never on the connection rows, so reconnecting or removing the wallet
 * can't destroy a funded key; Sōba signs its sends. Returned to the house when
 * the demo account ends.
 */
export const demoWallet = pgTable('demo_wallet', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  state: text('state').$type<'funding' | 'ready' | 'returning' | 'returned'>().notNull(),
  evmAddress: text('evm_address').notNull(),
  evmSecretId: text('evm_secret_id').references(() => vaultSecret.id, { onDelete: 'set null' }),
  evmConnectionId: text('evm_connection_id'),
  tonAddress: text('ton_address').notNull(),
  tonSecretId: text('ton_secret_id').references(() => vaultSecret.id, { onDelete: 'set null' }),
  tonConnectionId: text('ton_connection_id'),
  /** What the house sent, as decimal strings in wei and nanotons. */
  grantedWei: text('granted_wei').notNull().default('0'),
  grantedNano: text('granted_nano').notNull().default('0'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export const demoAccount = pgTable('demo_account', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  state: text('state').$type<'funding' | 'ready' | 'returning' | 'returned'>().notNull(),
  /** The wallet Sōba made for this demo account (public). */
  hlAddress: text('hl_address').notNull(),
  /** Its owner key, in the vault: it tops up, re-approves and returns the money. */
  hlOwnerSecretId: text('hl_owner_secret_id').references(() => vaultSecret.id, { onDelete: 'set null' }),
  /** The trading login made from it (an approved agent, like any user's). */
  hlConnectionId: text('hl_connection_id'),
  /** Test USDC granted from the house, in dollars. */
  grantedUsd: integer('granted_usd').notNull().default(0),
  lastError: text('last_error'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})
