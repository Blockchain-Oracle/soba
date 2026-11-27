import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_GLASSES_SETTINGS, TRADE, TradeRequestSchema } from '@soba/core'
import {
  checkOpenTerms,
  decodeCancel,
  decodeOpen,
  encodeCancel,
  encodeOpen,
  openTerms,
  presetOpen,
} from '../cards/open'
import { decodeAction } from '../cards/positions'
import type { OpenOrder, Position, PredictionPosition } from '../venues/types'
import { checkOpenOrder, checkPredictionAction, checkVenueAction, overLimit, riskUsd } from './orders'
import { TicketBook } from './tickets'

const position = (over: Partial<Position> = {}): Position => ({
  connectionId: 'hl',
  venue: 'hyperliquid',
  mode: 'test',
  symbol: 'ETH',
  instrument: 'ETH',
  side: 'long',
  size: 0.6,
  entryPrice: 3_000,
  markPrice: 3_100,
  unrealizedPnlUsd: 60,
  returnOnMargin: 0.1,
  leverage: 5,
  marginMode: 'isolated',
  liquidationPrice: 2_500,
  liquidationDistancePct: 19.4,
  stopPrice: null,
  takeProfitPrice: null,
  asOf: 0,
  ...over,
})

const bet = (over: Partial<PredictionPosition> = {}): PredictionPosition => ({
  connectionId: 'pm',
  venue: 'polymarket',
  mode: 'live',
  tokenId: '1',
  conditionId: '0x1',
  title: 'Will it?',
  slug: 'will-it',
  outcome: 'Yes',
  shares: 10,
  avgPrice: 0.4,
  price: 0.5,
  valueUsd: 5,
  costUsd: 4,
  pnlUsd: 1,
  pnlPct: 0.25,
  endsAt: null,
  redeemable: false,
  canTrade: true,
  asOf: 0,
  ...over,
})

const on = { instrument: 'ETH', side: 'long' } as const

describe('money at risk', () => {
  it('counts what goes in, never what comes out', () => {
    assert.equal(
      riskUsd({ kind: 'venue', connectionId: 'hl', action: { ...on, kind: 'margin', deltaUsd: 250 } }),
      250,
    )
    assert.equal(
      riskUsd({ kind: 'venue', connectionId: 'hl', action: { ...on, kind: 'margin', deltaUsd: -250 } }),
      0,
    )
    assert.equal(
      riskUsd({ kind: 'venue', connectionId: 'hl', action: { ...on, kind: 'close', percent: 100 } }),
      0,
    )
    assert.equal(
      riskUsd({ kind: 'prediction', connectionId: 'pm', action: { kind: 'buy', tokenId: '1', usd: 40 } }),
      40,
    )
    assert.equal(
      riskUsd({
        kind: 'prediction',
        connectionId: 'pm',
        action: { kind: 'sell', tokenId: '1', percent: 50 },
      }),
      0,
    )
  })
  it('refuses an order over the limit and lets one at the limit through', () => {
    assert.deepEqual(overLimit(1_001, 1_000), ['Over your $1,000 limit per order', 'Change it in Settings'])
    assert.equal(overLimit(1_000, 1_000), null)
    // Getting out is never capped.
    assert.equal(overLimit(0, TRADE.maxOrderChoices[0]), null)
  })
})

describe('what a position allows', () => {
  it('moves margin only on isolated positions', () => {
    assert.equal(checkVenueAction(position(), { ...on, kind: 'margin', deltaUsd: 25 }), null)
    assert.deepEqual(
      checkVenueAction(position({ marginMode: 'cross' }), { ...on, kind: 'margin', deltaUsd: 25 }),
      ['ETH uses cross margin', 'Margin moves on isolated ones only'],
    )
  })
  it('sets a stop only where there is none, and clears only one that exists', () => {
    assert.equal(checkVenueAction(position(), { ...on, kind: 'stop', distancePct: 2 }), null)
    assert.equal(
      checkVenueAction(position({ stopPrice: 2_900 }), { ...on, kind: 'stop', distancePct: 2 })?.[1],
      'Clear it first',
    )
    assert.deepEqual(checkVenueAction(position(), { ...on, kind: 'clearStop' }), ['ETH has no stop to clear'])
    assert.equal(checkVenueAction(position({ stopPrice: 2_900 }), { ...on, kind: 'clearStop' }), null)
  })
  it('trades a bet only live, with a key, before it resolves', () => {
    assert.equal(checkPredictionAction(bet()), null)
    assert.equal(checkPredictionAction(bet({ mode: 'test' }))?.[0], 'On Testnet, Polymarket is read-only')
    assert.equal(checkPredictionAction(bet({ redeemable: true }))?.[1], 'It won: redeem it on Polymarket')
    assert.equal(checkPredictionAction(bet({ canTrade: false }))?.[1], 'Turn on trading on the website')
  })
})

describe('website trade requests', () => {
  it('accepts the shapes the website sends', () => {
    assert.ok(TradeRequestSchema.safeParse({ kind: 'close', connectionId: 'c', ...on, percent: 50 }).success)
    assert.ok(
      TradeRequestSchema.safeParse({ kind: 'buyBet', connectionId: 'c', tokenId: '1', usd: 10 }).success,
    )
  })
  it('refuses odd values before anything is looked up', () => {
    assert.equal(
      TradeRequestSchema.safeParse({ kind: 'close', connectionId: 'c', ...on, percent: 0 }).success,
      false,
    )
    assert.equal(
      TradeRequestSchema.safeParse({ kind: 'close', connectionId: 'c', ...on, percent: 37.5 }).success,
      false,
    )
    assert.equal(
      TradeRequestSchema.safeParse({ kind: 'margin', connectionId: 'c', ...on, deltaUsd: 0 }).success,
      false,
    )
    assert.equal(
      TradeRequestSchema.safeParse({ kind: 'stop', connectionId: 'c', ...on, distancePct: 80 }).success,
      false,
    )
    assert.equal(TradeRequestSchema.safeParse({ kind: 'withdraw', connectionId: 'c' }).success, false)
  })
})

describe('held tickets', () => {
  it('runs a ticket once', () => {
    const book = new TicketBook<string>()
    const { id } = book.hold('close ETH')
    assert.equal(book.take(id)?.ticket, 'close ETH')
    assert.equal(book.take(id), null)
  })
  it('drops a ticket that waited too long', () => {
    const book = new TicketBook<string>()
    const { id } = book.hold('close ETH', { ttlMs: -1 })
    assert.equal(book.take(id), null)
  })
  it('keeps at most the newest few', () => {
    const book = new TicketBook<number>()
    const ids = Array.from({ length: TRADE.maxTickets + 2 }, (_, n) => book.hold(n).id)
    assert.equal(book.take(ids[0] ?? ''), null)
    assert.equal(book.take(ids.at(-1) ?? '')?.ticket, TRADE.maxTickets + 1)
  })
})

describe('trade: opening and managing from the ticket', () => {
  const order = (over: Partial<OpenOrder> = {}): OpenOrder => ({
    symbol: 'BTC',
    side: 'long',
    sizeUsd: 250,
    leverage: 5,
    orderType: 'market',
    stop: null,
    takeProfit: null,
    ...over,
  })

  it('counts a new position’s margin against the limit, and nothing for reducing or cancelling', () => {
    assert.equal(riskUsd({ kind: 'open', connectionId: 'hl', order: order() }), 50)
    assert.equal(riskUsd({ kind: 'open', connectionId: 'hl', order: order({ reduceOnly: true }) }), 0)
  })

  it('keeps targets and stops on their own side of the entry', () => {
    assert.equal(checkOpenOrder(order({ takeProfit: 61_000, stop: 57_000 }), 58_500), null)
    assert.match(checkOpenOrder(order({ takeProfit: 57_000 }), 58_500)?.[0] ?? '', /target goes above/)
    assert.match(checkOpenOrder(order({ side: 'short', stop: 57_000 }), 58_500)?.[0] ?? '', /stop goes above/)
    // A stop entry waits beyond the price, or it would fire at once.
    assert.match(
      checkOpenOrder(order({ orderType: 'stop', price: 57_000 }), 58_500)?.[0] ?? '',
      /waits above/,
    )
  })

  it('asks for a price, a duration, and no targets on reduce-only or TWAP', () => {
    const base = {
      kind: 'open',
      connectionId: 'hl',
      symbol: 'BTC',
      side: 'long',
      sizeUsd: 100,
      leverage: 5,
      marginMode: 'cross',
    }
    const issue = (extra: object) =>
      TradeRequestSchema.safeParse({ ...base, ...extra }).error?.issues[0]?.message
    assert.equal(issue({ orderType: 'limit' }), 'Pick a limit price')
    assert.equal(issue({ orderType: 'twap' }), 'Pick how long')
    assert.equal(
      issue({ orderType: 'market', reduceOnly: true, takeProfit: 70_000 }),
      'Targets and stops go on new positions only',
    )
    assert.equal(issue({ orderType: 'market', sizeUsd: 5 }), 'At least $10')
    assert.equal(TradeRequestSchema.safeParse({ ...base, orderType: 'market' }).success, true)
  })

  it('refuses a target that exists, leverage that is unchanged', () => {
    const on = { instrument: 'ETH', side: 'long' } as const
    assert.match(
      checkVenueAction(position({ takeProfitPrice: 3_300 }), {
        ...on,
        kind: 'target',
        distancePct: 4,
      })?.[1] ?? '',
      /Clear it first/,
    )
    assert.match(
      checkVenueAction(position(), { ...on, kind: 'leverage', leverage: 5 })?.[0] ?? '',
      /already at 5x/,
    )
  })

  it('decodes lens ids only for allowed choices', () => {
    assert.deepEqual(decodeOpen(encodeOpen('hl', 'BTC', 'short', 25)), {
      connectionId: 'hl',
      symbol: 'BTC',
      side: 'short',
      marginUsd: 25,
    })
    // A size off the presets is the most that fits ("Max"); nothing, a negative or a part of a cent isn't.
    assert.equal(decodeOpen('open|hl|BTC|long|26.4')?.marginUsd, 26.4)
    for (const bad of ['0', '-5', '26.001', 'max', ''])
      assert.equal(decodeOpen(`open|hl|BTC|long|${bad}`), null, bad)
    assert.deepEqual(decodeCancel(encodeCancel('hl', 'twap:7')), { connectionId: 'hl', orderId: 'twap:7' })
    assert.equal(decodeAction('hl|leverage|ETH|long|7'), null)
    assert.equal(decodeAction('hl|leverage|ETH|long|10')?.action.kind, 'leverage')
    assert.equal(decodeAction('hl|target|ETH|long|5')?.action.kind, 'target')
  })

  it('a lens limit is one of the steps, and sends the price reviewed', () => {
    const presets = DEFAULT_GLASSES_SETTINGS.presets
    assert.deepEqual(decodeOpen(encodeOpen('by', 'BTC', 'long', 25, 2)), {
      connectionId: 'by',
      symbol: 'BTC',
      side: 'long',
      marginUsd: 25,
      limitPct: 2,
    })
    for (const bad of ['l7', 'l0', '2', 'lx'])
      assert.equal(decodeOpen(`open|by|BTC|long|25|${bad}`), null, bad)
    const reviewed = presetOpen(
      { symbol: 'BTC', side: 'long', marginUsd: 25, mark: 60_000, limitPct: 2 },
      presets,
    )
    assert.equal(reviewed.orderType, 'limit')
    assert.equal(reviewed.price, 58_800)
    assert.ok((reviewed.stop ?? 0) < 58_800 && (reviewed.takeProfit ?? 0) > 58_800)
    // Sent a minute later at a new mark: the reviewed price and protection, not new ones.
    const later = presetOpen(
      { symbol: 'BTC', side: 'long', marginUsd: 25, mark: 61_000, limitPct: 2 },
      presets,
    )
    const sent = checkOpenTerms(later, openTerms(reviewed), 61_000)
    assert.equal(sent?.price, 58_800)
    assert.equal(sent?.stop, reviewed.stop)
    // A market order's terms never turn into a limit, nor a limit's into a market order.
    const market = presetOpen({ symbol: 'BTC', side: 'long', marginUsd: 25, mark: 60_000 }, presets)
    assert.equal(checkOpenTerms(market, openTerms(reviewed), 60_000), null)
    assert.equal(checkOpenTerms(later, openTerms(market), 61_000), null)
  })

  it('opens from a coin card with the presets’ leverage, stop and target', () => {
    const o = presetOpen(
      { symbol: 'BTC', side: 'short', marginUsd: 25, mark: 50_000 },
      DEFAULT_GLASSES_SETTINGS.presets,
    )
    assert.equal(o.sizeUsd, 25 * DEFAULT_GLASSES_SETTINGS.presets.openLeverage)
    assert.ok((o.stop ?? 0) > 50_000 && (o.takeProfit ?? Infinity) < 50_000)
  })
})
