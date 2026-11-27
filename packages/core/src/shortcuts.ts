import { z } from 'zod'
import type { AlertSettings } from './alerts'
import type { LensIcon } from './card'

/**
 * Shortcuts (plan §R5.5): When ⟨condition⟩ → Do ⟨action⟩. The server watches
 * them with nothing open, proposes the exact trade on the glasses (or in
 * Telegram when the glasses are off), and runs it only when the wearer says so.
 * The website, the phone page and voice all build rules from this one model,
 * and the compatibility table below is what every editor offers.
 */

export const SHORTCUTS = {
  maxPerUser: 30,
  /** "Repeat" waits at least this long between firings (minutes). */
  cooldownChoicesMin: [5, 15, 60, 240, 1440],
  defaultCooldownMin: 5,
  /** A proposal to trade at market lives this long; stops, targets, margin, cancels and moves live longer. */
  marketTtlMs: 30_000,
  otherTtlMs: 60_000,
  /** A rule doesn't fire in its first moments: the first REST read and the first live price can differ. */
  warmupMs: 30_000,
  /** Liquidation lines re-arm only once the position is this many points back out. */
  liqRearmPct: 3,
  /** Other lines re-arm once the value is back past the line by this share of the line (ROI 30% → 27%). */
  rearmShare: 0.1,
  /** Price samples kept per coin for "moves X% in N minutes" (one a minute is plenty). */
  sampleEveryMs: 20_000,
  maxWindowMin: 240,
  /** Suggested values for each editor field (any value in range is accepted). */
  choices: {
    liqPct: [3, 5, 10, 15, 20],
    roiPct: [-50, -25, 10, 20, 30, 50, 100],
    pnlUsd: [-500, -100, 100, 500, 1000],
    fundingApr: [25, 50, 100, 200],
    movePct: [1, 2, 3, 5, 10],
    moveMinutes: [5, 15, 60, 240],
    oddsCents: [5, 10, 20, 80, 90, 95],
    balanceUsd: [50, 100, 500, 1000],
    closePct: [25, 33, 50, 75, 100],
    stopPct: [1, 2, 3, 5, 10],
    targetPct: [2, 4, 5, 10, 20],
    marginUsd: [10, 25, 50, 100, 250],
    moneyUsd: [10, 25, 50, 100, 250],
    sellBetPct: [25, 50, 100],
    buyBetUsd: [5, 10, 25, 50],
  },
} as const

const Coin = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .transform((s) => s.toUpperCase())
const Side = z.enum(['long', 'short'])
const Op = z.enum(['above', 'below'])
const Pct = z.number().positive().max(100)

/** What sets a shortcut off. Scope rides inside: no coin means every position (or bet, or app). */
export const ShortcutWhenSchema = z.discriminatedUnion('k', [
  /** A position's liquidation is closer than `below` percent of its price. */
  z.object({ k: z.literal('liq'), below: Pct, coin: Coin.optional(), side: Side.optional() }),
  /** Return on margin crosses a line (30 = +30%). */
  z.object({
    k: z.literal('roi'),
    op: Op,
    pct: z.number().min(-100).max(10_000),
    coin: Coin.optional(),
    side: Side.optional(),
  }),
  /** Open PnL crosses a line in dollars. */
  z.object({
    k: z.literal('pnl'),
    op: Op,
    usd: z.number().min(-1e9).max(1e9),
    coin: Coin.optional(),
    side: Side.optional(),
  }),
  /** The position pays funding at more than this yearly rate. */
  z.object({
    k: z.literal('funding'),
    aprPct: z.number().positive().max(10_000),
    coin: Coin.optional(),
    side: Side.optional(),
  }),
  /** An order filled (a coin's, or any). */
  z.object({ k: z.literal('filled'), coin: Coin.optional() }),
  /** A coin's price crosses a line. */
  z.object({ k: z.literal('price'), coin: Coin, op: Op, value: z.number().positive() }),
  /** A coin's price moved this much within the last N minutes (no coin: every position's coin). */
  z.object({
    k: z.literal('move'),
    pct: Pct,
    minutes: z.number().int().min(1).max(SHORTCUTS.maxWindowMin),
    dir: z.enum(['up', 'down', 'either']),
    coin: Coin.optional(),
  }),
  /** A bet's odds cross a line, or move this many cents since the last firing. */
  z.object({
    k: z.literal('odds'),
    op: z.enum(['above', 'below', 'moves']),
    cents: z.number().min(1).max(99),
    tokenId: z.string().max(100).optional(),
    title: z.string().max(140).optional(),
  }),
  /** An app's value, or what's free to trade there (`of: 'free'`), crosses a line. */
  z.object({
    k: z.literal('balance'),
    op: Op,
    usd: z.number().min(0).max(1e9),
    of: z.enum(['total', 'free']).optional(),
    connectionId: z.string().max(64).optional(),
    app: z.string().max(40).optional(),
  }),
  /** The wearer says this phrase (to the glasses or to Ask). */
  z.object({ k: z.literal('phrase'), text: z.string().trim().min(2).max(40), coin: Coin.optional() }),
])
export type ShortcutWhen = z.infer<typeof ShortcutWhenSchema>
export type WhenKind = ShortcutWhen['k']

const Usd = z.number().positive().max(1_000_000)

/** What it proposes. Amounts are exact; the server sizes them against the position when it fires. */
export const ShortcutDoSchema = z.discriminatedUnion('k', [
  z.object({ k: z.literal('notify') }),
  z.object({ k: z.literal('close'), pct: Pct }),
  z.object({ k: z.literal('stopToEntry') }),
  z.object({ k: z.literal('stop'), pct: z.number().positive().max(50) }),
  z.object({ k: z.literal('target'), pct: z.number().positive().max(500) }),
  z.object({ k: z.literal('margin'), usd: Usd }),
  /** Cancel the coin's other open orders (the rest of a ladder, a stale limit). */
  z.object({ k: z.literal('cancel') }),
  /** Spot: buy or sell this much of the condition's coin. */
  z.object({ k: z.literal('swap'), side: z.enum(['buy', 'sell']), usd: Usd }),
  /** Hyperliquid: move money between spot and perps. */
  z.object({ k: z.literal('move'), to: z.enum(['perps', 'spot']), usd: Usd }),
  z.object({ k: z.literal('sellBet'), pct: Pct }),
  z.object({ k: z.literal('buyBet'), usd: Usd }),
  /** Every position at once (Add missing stops, Add entry stops, Close all positions), reviewed as one set. */
  z.object({ k: z.literal('bulk'), which: z.enum(['protect', 'lock', 'close']) }),
])
export type ShortcutDo = z.infer<typeof ShortcutDoSchema>
export type DoKind = ShortcutDo['k']

/**
 * Which actions each condition can propose. Shared by every editor and checked
 * by the server: "liq under 5% → stop to entry" can't be made (a position near
 * liquidation is losing, so its entry is the wrong side of the price).
 */
export const DO_FOR: Record<WhenKind, readonly DoKind[]> = {
  liq: ['notify', 'close', 'margin', 'move', 'cancel'],
  roi: ['notify', 'close', 'stopToEntry', 'stop', 'target'],
  pnl: ['notify', 'close', 'stopToEntry', 'stop', 'target'],
  funding: ['notify', 'close'],
  filled: ['notify', 'stop', 'target'],
  price: ['notify', 'close', 'stopToEntry', 'stop', 'target', 'cancel', 'swap'],
  move: ['notify', 'close', 'stop', 'cancel'],
  odds: ['notify', 'sellBet', 'buyBet'],
  balance: ['notify', 'move'],
  phrase: ['bulk', 'close', 'stopToEntry', 'stop', 'target', 'cancel'],
}

/** Proposals that trade at market expire sooner than resting orders and transfers. */
export const MARKET_KINDS: readonly DoKind[] = ['close', 'swap', 'sellBet', 'buyBet', 'bulk']

export const ShortcutSourceSchema = z.enum(['starter', 'template', 'website', 'voice', 'phone'])

/**
 * Where a shortcut's trade request asks you (a notice only tells, wherever
 * alerts go). `first`: the glasses when they're on, else Telegram (the default).
 */
export const ASK_ON = ['first', 'both', 'telegram', 'glasses'] as const
export type AskOn = (typeof ASK_ON)[number]
export const ASK_ON_LABEL: Record<AskOn, string> = {
  first: 'Glasses, else Telegram',
  both: 'Glasses and Telegram',
  telegram: 'Telegram only',
  glasses: 'Glasses only',
}

/** Where a trade request goes now, from its setting and whether any glasses are on. */
export function askWhere(askOn: AskOn, glassesOn: boolean): { lens: boolean; telegram: boolean } {
  return {
    lens: askOn !== 'telegram' && glassesOn,
    telegram: askOn === 'telegram' || askOn === 'both' || (askOn === 'first' && !glassesOn),
  }
}
export type ShortcutSource = z.infer<typeof ShortcutSourceSchema>

const RuleShape = z.object({
  name: z.string().trim().min(1).max(40),
  when: ShortcutWhenSchema,
  do: ShortcutDoSchema,
  /** False: switches itself off after it fires once. */
  repeat: z.boolean().default(true),
  cooldownMin: z.number().int().min(1).max(1440).default(SHORTCUTS.defaultCooldownMin),
  /** Where its trade request asks you. */
  askOn: z.enum(ASK_ON).default('first'),
})

function checkRule(rule: { when: ShortcutWhen; do: ShortcutDo }, ctx: z.RefinementCtx): void {
  if (!DO_FOR[rule.when.k].includes(rule.do.k)) {
    ctx.addIssue({
      code: 'custom',
      path: ['do'],
      message: `“${describeWhen(rule.when)}” can’t ${describeDo(rule.do).toLowerCase()}`,
    })
  }
  // A position action on a phrase needs to know which coin.
  if (rule.when.k === 'phrase' && rule.do.k !== 'bulk' && !rule.when.coin) {
    ctx.addIssue({ code: 'custom', path: ['when', 'coin'], message: 'Say which coin this phrase acts on' })
  }
  if (rule.do.k === 'swap' && rule.when.k !== 'price') {
    ctx.addIssue({ code: 'custom', path: ['do'], message: 'A swap needs a coin price to watch' })
  }
}

/** A rule as made in an editor or by voice (before it's saved). */
export const ShortcutRuleSchema = RuleShape.superRefine(checkRule)
export type ShortcutRule = z.infer<typeof ShortcutRuleSchema>

/** A saved shortcut. */
export const ShortcutSchema = RuleShape.extend({
  id: z.string(),
  on: z.boolean(),
  source: ShortcutSourceSchema,
  createdAt: z.number(),
  /** When it last fired (null: never). */
  firedAt: z.number().nullable(),
}).superRefine(checkRule)
export type Shortcut = z.infer<typeof ShortcutSchema>

/** What a shortcut run ended as, in its history (Activity rows of kind `shortcut`). */
/** How a run ended. `partial`: some steps went through, a later one didn't (never replayed). */
export const SHORTCUT_OUTCOMES = [
  'proposed',
  'filled',
  'partial',
  'failed',
  'expired',
  'skipped',
  'notified',
] as const
export type ShortcutOutcome = (typeof SHORTCUT_OUTCOMES)[number]

// ── Words ──────────────────────────────────────────────────────────────────

const usd = (n: number) =>
  `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`
const pct = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`
const sideWord = (side?: 'long' | 'short') => (side ? ` ${side}` : '')
const whose = (coin?: string, side?: 'long' | 'short', any = 'Any position') =>
  coin ? `${coin.toUpperCase()}${sideWord(side)}` : side ? `Any ${side}` : any

/** The condition in a few words: "ETH liq under 5%", "Any bet moves 10¢". */
export function describeWhen(when: ShortcutWhen): string {
  switch (when.k) {
    case 'liq':
      return `${whose(when.coin, when.side)} liq under ${pct(when.below)}`
    case 'roi':
      return `${whose(when.coin, when.side)} ${when.op} ${when.pct > 0 ? '+' : ''}${pct(when.pct)} on margin`
    case 'pnl':
      return `${whose(when.coin, when.side)} P/L ${when.op} ${usd(when.usd)}`
    case 'funding':
      return `${whose(when.coin, when.side)} pays funding over ${pct(when.aprPct)} a year`
    case 'filled':
      return when.coin ? `Your ${when.coin.toUpperCase()} order fills` : 'An order fills'
    case 'price':
      return `${when.coin.toUpperCase()} ${when.op} ${usd(when.value)}`
    case 'move': {
      const which = when.coin?.toUpperCase() ?? 'A position’s price'
      const how = when.dir === 'up' ? 'rises' : when.dir === 'down' ? 'falls' : 'moves'
      return `${which} ${how} ${pct(when.pct)} in ${minutes(when.minutes)}`
    }
    case 'odds': {
      const bet = when.title ? short(when.title, 32) : 'Any bet'
      return when.op === 'moves' ? `${bet} moves ${when.cents}¢` : `${bet} ${when.op} ${when.cents}¢`
    }
    case 'balance':
      return `${when.app ?? 'An app'}${when.of === 'free' ? ' free' : ''} ${when.op === 'below' ? 'under' : 'over'} ${usd(when.usd)}`
    case 'phrase':
      return `You say “${when.text}”${when.coin ? ` (${when.coin})` : ''}`
  }
}

/** The action in a few words: "Close 50%", "Move $100 to perps". */
export function describeDo(action: ShortcutDo): string {
  switch (action.k) {
    case 'notify':
      return 'Notify me'
    case 'close':
      return action.pct >= 100 ? 'Close it' : `Close ${pct(action.pct)}`
    case 'stopToEntry':
      return 'Stop to entry'
    case 'stop':
      return `Stop ${pct(action.pct)} away`
    case 'target':
      return `Target ${pct(action.pct)} away`
    case 'margin':
      return `Add ${usd(action.usd)} margin`
    case 'cancel':
      return 'Cancel the rest'
    case 'swap':
      return `${action.side === 'buy' ? 'Buy' : 'Sell'} ${usd(action.usd)} spot`
    case 'move':
      return `Move ${usd(action.usd)} to ${action.to}`
    case 'sellBet':
      return action.pct >= 100 ? 'Sell the bet' : `Sell ${pct(action.pct)} of it`
    case 'buyBet':
      return `Buy ${usd(action.usd)} more`
    case 'bulk':
      return action.which === 'protect'
        ? 'Add missing stops'
        : action.which === 'lock'
          ? 'Add entry stops'
          : 'Close all positions'
  }
}

/** One sentence: "When ETH liq under 5% → close 50%", "When any bet moves 10¢ → notify me". */
export function describeShortcut(
  rule: Pick<ShortcutRule, 'when' | 'do'> & { source?: Shortcut['source'] },
): string {
  const when = describeWhen(rule.when).replace(/^(Any|An|A|You|Your) /, (w) => w.toLowerCase())
  // Every action starts with its verb ("Close", "Move", "Protect").
  const act = describeDo(rule.do)
  const protection =
    rule.source === 'starter' && rule.when.k === 'liq' && rule.do.k === 'notify'
      ? ', without a current full-position stop before liquidation'
      : ''
  return `When ${when}${protection} → ${act[0]!.toLowerCase()}${act.slice(1)}`
}

/** The lens icon for a fired shortcut: what kind of moment it is. */
export function shortcutIcon(when: ShortcutWhen): LensIcon {
  switch (when.k) {
    case 'liq':
    case 'funding':
      return 'warning'
    case 'roi':
    case 'pnl':
    case 'price':
    case 'balance':
      return when.op === 'above' ? 'up' : 'down'
    case 'move':
      return when.dir === 'down' ? 'down' : 'up'
    case 'odds':
      return when.op === 'below' ? 'down' : 'up'
    case 'filled':
    case 'phrase':
      return 'bell'
  }
}

const minutes = (m: number) => (m % 60 === 0 ? `${m / 60} h` : `${m} min`)
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

// ── Templates and starters ─────────────────────────────────────────────────

export const TEMPLATE_GROUPS = ['protect', 'profit', 'market', 'orders', 'wallets', 'bets', 'voice'] as const
export type TemplateGroup = (typeof TEMPLATE_GROUPS)[number]
export const TEMPLATE_GROUP_NAMES: Record<TemplateGroup, string> = {
  protect: 'Protect',
  profit: 'Take profit',
  market: 'Market',
  orders: 'Orders',
  wallets: 'Wallets',
  bets: 'Bets',
  voice: 'Voice',
}

export interface ShortcutTemplate {
  id: string
  group: TemplateGroup
  rule: ShortcutRule
  /** The editor opens on this field first (a price line needs your number). */
  ask?: 'coin' | 'price'
}

const t = (
  id: string,
  group: TemplateGroup,
  rule: Omit<ShortcutRule, 'repeat' | 'cooldownMin' | 'askOn'> & Partial<ShortcutRule>,
  ask?: ShortcutTemplate['ask'],
): ShortcutTemplate => ({
  id,
  group,
  rule: { repeat: true, cooldownMin: SHORTCUTS.defaultCooldownMin, askOn: 'first', ...rule },
  ...(ask ? { ask } : {}),
})

export const SHORTCUT_TEMPLATES: ShortcutTemplate[] = [
  t('protect-half', 'protect', {
    name: 'Protect positions',
    when: { k: 'liq', below: 5 },
    do: { k: 'close', pct: 50 },
  }),
  t('protect-margin', 'protect', {
    name: 'Margin before liquidation',
    when: { k: 'liq', below: 10 },
    do: { k: 'margin', usd: 50 },
  }),
  t('protect-topup', 'protect', {
    name: 'Top up perps',
    when: { k: 'liq', below: 10 },
    do: { k: 'move', to: 'perps', usd: 100 },
  }),
  // P4 (`36-` Proposals): keep money ready to trade with, moved from spot when free runs low.
  t('protect-free', 'protect', {
    name: 'Keep money to trade',
    when: { k: 'balance', of: 'free', op: 'below', usd: 50 },
    do: { k: 'move', to: 'perps', usd: 100 },
    cooldownMin: 60,
  }),
  t('profit-lock', 'profit', {
    name: 'Stop at entry',
    when: { k: 'roi', op: 'above', pct: 30 },
    do: { k: 'stopToEntry' },
  }),
  t('profit-half', 'profit', {
    name: 'Close 50%',
    when: { k: 'roi', op: 'above', pct: 50 },
    do: { k: 'close', pct: 50 },
  }),
  t('profit-target', 'profit', {
    name: 'Set a target',
    when: { k: 'roi', op: 'above', pct: 20 },
    do: { k: 'target', pct: 10 },
  }),
  t('market-move', 'market', {
    name: 'Sudden move',
    when: { k: 'move', pct: 3, minutes: 15, dir: 'either' },
    do: { k: 'notify' },
  }),
  t(
    'market-line',
    'market',
    {
      name: 'Price line',
      when: { k: 'price', coin: 'ETH', op: 'above', value: 2000 },
      do: { k: 'notify' },
      repeat: false,
    },
    'price',
  ),
  t('market-funding', 'market', {
    name: 'Funding drain',
    when: { k: 'funding', aprPct: 50 },
    do: { k: 'notify' },
    cooldownMin: 240,
  }),
  t('orders-stop', 'orders', { name: 'Stop after a fill', when: { k: 'filled' }, do: { k: 'stop', pct: 5 } }),
  t('orders-notify', 'orders', { name: 'Fill alert', when: { k: 'filled' }, do: { k: 'notify' } }),
  t('wallets-low', 'wallets', {
    name: 'Low balance',
    when: { k: 'balance', op: 'below', usd: 100 },
    do: { k: 'notify' },
    cooldownMin: 1440,
  }),
  t('bets-cashout', 'bets', {
    name: 'Sell bet at set price',
    when: { k: 'odds', op: 'above', cents: 95 },
    do: { k: 'sellBet', pct: 100 },
  }),
  t('bets-swing', 'bets', {
    name: 'Odds swing',
    when: { k: 'odds', op: 'moves', cents: 10 },
    do: { k: 'notify' },
  }),
  t('voice-protect', 'voice', {
    name: 'Protect all by voice',
    when: { k: 'phrase', text: 'protect all' },
    do: { k: 'bulk', which: 'protect' },
  }),
]

/**
 * Today's alert settings as the first shortcuts (they only notify). Seeded once
 * per user; after that the shortcuts are the source of truth.
 */
export function starterShortcuts(alerts: AlertSettings): (ShortcutRule & { on: boolean })[] {
  return [
    {
      name: 'Near liquidation',
      when: { k: 'liq', below: alerts.liquidation.withinPct },
      do: { k: 'notify' },
      repeat: true,
      cooldownMin: 10,
      askOn: 'first',
      on: alerts.liquidation.on,
    },
    {
      name: 'Big move',
      when: { k: 'move', pct: 3, minutes: 60, dir: 'either' },
      do: { k: 'notify' },
      repeat: true,
      cooldownMin: 10,
      askOn: 'first',
      on: alerts.move.on,
    },
    {
      name: 'Odds swing',
      when: { k: 'odds', op: 'moves', cents: alerts.odds.points },
      do: { k: 'notify' },
      repeat: true,
      cooldownMin: 10,
      askOn: 'first',
      on: alerts.odds.on,
    },
  ]
}
