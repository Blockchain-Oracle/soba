import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_GLASSES_SETTINGS,
  type Portfolio,
  type PortfolioConnection,
  TradeRequestSchema,
} from '@soba/core'
import { riskUsd } from '../trade/orders'
import type { Intent } from '../voice/intent'
import { buildWorld, resolveIntent } from '../voice/world'
import { decodeMove, decodeSwap, encodeMove, encodeSwap, swapWords, transferWords } from './swap'

const NOW = Date.UTC(2026, 10, 25, 12)

describe('swap and move words', () => {
  it('buying reads as a swap from the quote coin, with the amount it gets', () => {
    const w = swapWords(
      { sell: 'USDC', buy: 'HYPE', amountUsd: 25 },
      { price: 40, quote: 'USDC', venue: 'hyperliquid', mode: 'test' },
    )
    assert.equal(w.label, 'Buy HYPE')
    assert.equal(w.tag, '$25')
    assert.equal(w.confirm[0]?.text, 'Swap $25 USDC to HYPE')
    assert.equal(w.confirm[1]?.text, 'About 0.625 HYPE at $40')
  })

  it('selling names the coin and what it sells', () => {
    const w = swapWords(
      { sell: 'ETH', buy: 'USDT', amountUsd: 50 },
      { price: 2_000, quote: 'USDT', venue: 'bybit', mode: 'test' },
    )
    assert.equal(w.label, 'Sell ETH')
    assert.equal(w.confirm[0]?.text, 'Swap $50 of ETH to USDT')
    assert.equal(w.confirm[1]?.text, 'Sells about 0.025 ETH at $2,000')
  })

  it('a move says it stays on the account, in the venue’s own words', () => {
    const hl = transferWords(
      { to: 'spot', amountUsd: 10 },
      { quote: 'USDC', venue: 'hyperliquid', mode: 'test' },
    )
    assert.equal(hl.label, 'Move to spot')
    assert.equal(hl.confirm[1]?.text, 'From perps, on this account only')
    const binance = transferWords(
      { to: 'perps', amountUsd: 10 },
      { quote: 'USDT', venue: 'binance', mode: 'live' },
    )
    assert.equal(binance.label, 'Move to futures')
    assert.equal(binance.confirm[0]?.text, 'Move $10 USDT to futures')
  })
})

describe('lens ids for swap and move', () => {
  it('round-trip preset amounts', () => {
    const swap = { sell: 'USDC', buy: 'HYPE', amountUsd: 25 }
    assert.deepEqual(decodeSwap(encodeSwap('c1', swap)), { connectionId: 'c1', order: swap })
    const move = { to: 'perps' as const, amountUsd: 100 }
    assert.deepEqual(decodeMove(encodeMove('c1', move)), { connectionId: 'c1', order: move })
  })

  it('refuse tampered amounts, coins and destinations', () => {
    assert.equal(decodeSwap('swap|c1|USDC|HYPE|9999'), null)
    assert.equal(decodeSwap('swap|c1|USDC|USDC|25'), null)
    assert.equal(decodeSwap('swap|c1|USDC|HY PE|25'), null)
    assert.equal(decodeMove('move|c1|0xabc|25'), null)
    assert.equal(decodeMove('move|c1|spot|26'), null)
    assert.equal(decodeMove('move||spot|25'), null)
  })
})

describe('swap risk and request shapes', () => {
  it('only spending the quote coin counts against the order cap', () => {
    const buy = {
      kind: 'swap' as const,
      connectionId: 'c1',
      quote: 'USDC',
      order: { sell: 'USDC', buy: 'HYPE', amountUsd: 40 },
    }
    assert.equal(riskUsd(buy), 40)
    assert.equal(riskUsd({ ...buy, order: { sell: 'HYPE', buy: 'USDC', amountUsd: 40 } }), 0)
    assert.equal(riskUsd({ kind: 'transfer', connectionId: 'c1', order: { to: 'spot', amountUsd: 500 } }), 0)
  })

  it('the website request needs at least the smallest swap and a real destination', () => {
    const ok = TradeRequestSchema.safeParse({
      kind: 'swap',
      connectionId: 'c1',
      sell: 'USDC',
      buy: 'HYPE',
      amountUsd: 10,
    })
    assert.equal(ok.success, true)
    const small = TradeRequestSchema.safeParse({
      kind: 'swap',
      connectionId: 'c1',
      sell: 'USDC',
      buy: 'HYPE',
      amountUsd: 5,
    })
    assert.equal(small.success, false)
    const away = TradeRequestSchema.safeParse({
      kind: 'transfer',
      connectionId: 'c1',
      to: '0xabc',
      amountUsd: 20,
    })
    assert.equal(away.success, false)
  })
})

// ── Voice: "swap half my ETH to USDC", "move $50 to spot" ───────────────────

const app = (over: Partial<PortfolioConnection>): PortfolioConnection => ({
  connectionId: 'bybit-test',
  venue: 'bybit',
  mode: 'test',
  accountRef: 'UID 1',
  health: 'live',
  lastError: null,
  valueUsd: 5_000,
  freeUsd: 3_000,
  pnlUsd: 0,
  canTrade: true,
  capabilities: { can: ['manage', 'open', 'swap'], off: null },
  positions: [],
  predictions: [],
  holdings: [
    { asset: 'USDT', amount: 3_000, valueUsd: 3_000 },
    { asset: 'ETH', amount: 1, valueUsd: 2_000 },
  ],
  orders: [],
  spot: { quote: 'USDT', coins: ['HYPE', 'BTC', 'ETH', 'SOL'] },
  asOf: NOW,
  ...over,
})

function voiceWorld(connections: PortfolioConnection[]) {
  const portfolio: Portfolio = {
    mode: 'test',
    demo: false,
    totals: { valueUsd: 5_000, pnlUsd: 0, positions: 0, predictions: 0, apps: connections.length },
    connections,
    asOf: NOW,
  }
  return buildWorld({
    portfolio,
    watchlist: [],
    quotes: new Map(),
    shortcuts: [],
    presets: DEFAULT_GLASSES_SETTINGS.presets,
    readOnly: false,
    now: NOW,
  })
}

const action = (more: Partial<NonNullable<Intent['action']>>): Intent => ({
  kind: 'action',
  lines: [],
  priceOf: null,
  rule: null,
  alert: null,
  action: {
    verb: 'swap',
    ref: '',
    percent: null,
    usd: null,
    stopPct: null,
    targetPct: null,
    leverage: null,
    symbol: null,
    side: null,
    direction: null,
    to: null,
    network: null,
    outcome: null,
    market: null,
    ...more,
  },
})

const price = (symbol: string) => (symbol === 'HYPE' ? 40 : symbol === 'ETH' ? 2_000 : null)

describe('spoken swaps and moves', () => {
  it('"swap half my ETH to USDC" sells half the ETH held, for the app’s quote coin', () => {
    const out = resolveIntent(
      action({ symbol: 'ETH', direction: 'sell', percent: 50 }),
      voiceWorld([app({})]),
      price,
    )
    assert.equal(out.kind, 'ticket')
    if (out.kind !== 'ticket') return
    assert.deepEqual(out.ticket, {
      kind: 'swap',
      connectionId: 'bybit-test',
      quote: 'USDT',
      order: { sell: 'ETH', buy: 'USDT', amountUsd: 1_000 },
    })
    assert.equal(out.confirm[0]?.text, 'Swap $1,000 of ETH to USDT')
  })

  it('"buy $20 of HYPE" spends the quote coin', () => {
    const out = resolveIntent(
      action({ symbol: 'HYPE', direction: 'buy', usd: 20 }),
      voiceWorld([app({})]),
      price,
    )
    assert.equal(out.kind, 'ticket')
    if (out.kind === 'ticket') assert.equal(out.label, 'Buy HYPE')
  })

  it('refuses a swap below the smallest size, and on an app that can’t swap', () => {
    const tiny = resolveIntent(
      action({ symbol: 'ETH', direction: 'sell', usd: 4 }),
      voiceWorld([app({})]),
      price,
    )
    assert.deepEqual(tiny, { kind: 'refuse', lines: ['At least $10 a swap', 'That was $4.00'] })
    const off = resolveIntent(
      action({ symbol: 'ETH', direction: 'sell', usd: 20 }),
      voiceWorld([app({ capabilities: { can: ['manage'], off: null }, spot: undefined })]),
      price,
    )
    assert.equal(off.kind, 'refuse')
  })

  it('"move $50 to spot" needs an app that can move, and stays on it', () => {
    const none = resolveIntent(action({ verb: 'move', to: 'spot', usd: 50 }), voiceWorld([app({})]), price)
    assert.equal(none.kind, 'refuse')
    const hl = app({
      connectionId: 'hl-test',
      venue: 'hyperliquid',
      capabilities: { can: ['manage', 'open', 'swap', 'move'], off: null },
      spot: { quote: 'USDC', coins: ['HYPE'] },
    })
    const out = resolveIntent(action({ verb: 'move', to: 'spot', usd: 50 }), voiceWorld([hl]), price)
    assert.equal(out.kind, 'ticket')
    if (out.kind === 'ticket')
      assert.deepEqual(out.ticket, {
        kind: 'transfer',
        connectionId: 'hl-test',
        order: { to: 'spot', amountUsd: 50 },
      })
  })
})

describe('spoken wallet swaps', () => {
  const trust = app({
    connectionId: 'trust-test',
    venue: 'trust',
    capabilities: { can: ['send', 'swap'], off: null },
    holdings: [
      { asset: 'ETH', amount: 0.02, valueUsd: 40, network: 'Sepolia' },
      { asset: 'USDC', amount: 30, valueUsd: 30, network: 'Sepolia' },
      { asset: 'ETH', amount: 0.05, valueUsd: 100, network: 'Base Sepolia' },
    ],
    spot: {
      quote: 'USDC',
      coins: ['ETH'],
      networks: [
        { key: 'sepolia', name: 'Sepolia', quote: 'USDC', coins: ['ETH'], nativeOnly: false },
        { key: 'base-sepolia', name: 'Base Sepolia', quote: 'USDC', coins: ['ETH'], nativeOnly: true },
      ],
    },
  })

  it('"sell half my ETH" sells on the network holding the most ETH, approved once', () => {
    const out = resolveIntent(
      action({ symbol: 'ETH', direction: 'sell', percent: 50 }),
      voiceWorld([trust]),
      price,
    )
    assert.equal(out.kind, 'ticket')
    if (out.kind !== 'ticket') return
    assert.deepEqual(out.ticket, {
      kind: 'swap',
      connectionId: 'trust-test',
      quote: 'USDC',
      order: { sell: 'ETH', buy: 'USDC', amountUsd: 50, network: 'base-sepolia' },
    })
    assert.equal(out.label, 'Sell ETH on Base Sepolia')
    assert.equal(out.confirm[3]?.text, 'Approve in Trust Wallet')
  })

  it('"buy $20 of ETH on Sepolia" uses the named network, approved twice', () => {
    const out = resolveIntent(
      action({ symbol: 'ETH', direction: 'buy', usd: 20, network: 'Sepolia' }),
      voiceWorld([trust]),
      price,
    )
    assert.equal(out.kind, 'ticket')
    if (out.kind !== 'ticket') return
    assert.equal((out.ticket as { order: { network?: string } }).order.network, 'sepolia')
    assert.equal(out.confirm[3]?.text, 'Approve twice in Trust Wallet')
  })

  it('refuses buying where only the network’s own coin sells', () => {
    const out = resolveIntent(
      action({ symbol: 'ETH', direction: 'buy', usd: 20, network: 'Base Sepolia' }),
      voiceWorld([trust]),
      price,
    )
    assert.deepEqual(out, {
      kind: 'refuse',
      lines: ['On Base Sepolia, only ETH sells', 'Say "sell ETH" instead'],
    })
  })
})
