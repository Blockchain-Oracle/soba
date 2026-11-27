import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_GLASSES_SETTINGS, type Portfolio, VOICE, type WatchItem } from '@soba/core'
import type { Position, PredictionPosition } from '../venues/types'
import type { Intent } from './intent'
import { cleanKeyterms } from './stt'
import { buildWorld, resolveIntent, spokenApps, type VoiceWorld } from './world'

const NOW = Date.UTC(2026, 10, 25, 12)

const position = (over: Partial<Position> = {}): Position => ({
  connectionId: 'hl-test',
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
  marginMode: 'cross',
  liquidationPrice: 2_500,
  liquidationDistancePct: 19.4,
  stopPrice: null,
  takeProfitPrice: null,
  asOf: NOW,
  ...over,
})

const bet = (over: Partial<PredictionPosition> = {}): PredictionPosition => ({
  connectionId: 'pm-live',
  venue: 'polymarket',
  mode: 'live',
  tokenId: '123',
  conditionId: '0xabc',
  title: 'Will BTC hit 100k in 2026?',
  slug: 'btc-100k',
  outcome: 'Yes',
  shares: 100,
  avgPrice: 0.4,
  price: 0.5,
  valueUsd: 50,
  costUsd: 40,
  pnlUsd: 10,
  pnlPct: 0.25,
  endsAt: null,
  redeemable: false,
  canTrade: true,
  asOf: NOW,
  ...over,
})

function world(
  opts: { positions?: Position[]; bets?: PredictionPosition[]; canTrade?: boolean; readOnly?: boolean } = {},
): VoiceWorld {
  const positions = opts.positions ?? [position()]
  const bets = opts.bets ?? []
  const connection = (id: string, venue: 'hyperliquid' | 'polymarket') => ({
    connectionId: id,
    venue,
    mode: venue === 'hyperliquid' ? ('test' as const) : ('live' as const),
    accountRef: '0x1',
    health: 'live' as const,
    lastError: null,
    valueUsd: 1_000,
    freeUsd: 500,
    pnlUsd: 60,
    login: {
      state: opts.canTrade === false ? ('read-only' as const) : ('trading' as const),
      allows: [
        'manage',
        'open',
        'close',
        'stop',
        'target',
        'margin',
        'leverage',
        'bet',
        'cancel',
      ] as import('@soba/core').Action[],
      warnings: [],
    },
    can:
      opts.canTrade === false
        ? []
        : venue === 'hyperliquid'
          ? ['manage' as const, 'open' as const]
          : ['bet' as const],
    positions: positions.filter((p) => p.connectionId === id),
    predictions: bets.filter((b) => b.connectionId === id),
    holdings: [],
    orders: [],
    asOf: NOW,
  })
  const portfolio: Portfolio = {
    mode: 'test',
    demo: opts.readOnly ?? false,
    totals: { valueUsd: 2_000, pnlUsd: 70, positions: positions.length, predictions: bets.length, apps: 2 },
    connections: [connection('hl-test', 'hyperliquid'), connection('pm-live', 'polymarket')],
    asOf: NOW,
  }
  const watchlist: WatchItem[] = [{ id: 'w-btc', kind: 'coin', symbol: 'BTC', alerts: [] }]
  return buildWorld({
    portfolio,
    watchlist,
    quotes: new Map([['w-btc', { itemId: 'w-btc', price: 64_000, change24h: 0.01 }]]),
    shortcuts: [],
    presets: DEFAULT_GLASSES_SETTINGS.presets,
    readOnly: opts.readOnly ?? false,
    now: NOW,
  })
}

const intent = (over: Partial<Intent>): Intent => ({
  kind: 'action',
  lines: [],
  priceOf: null,
  action: null,
  rule: null,
  alert: null,
  app: null,
  pause: null,
  help: null,
  ...over,
})

const act = (
  verb: NonNullable<Intent['action']>['verb'],
  ref: string,
  more: Partial<NonNullable<Intent['action']>> = {},
) =>
  intent({
    action: {
      verb,
      ref,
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

const prices = (symbol: string) => (symbol === 'BTC' ? 64_000 : symbol === 'SOL' ? 140 : null)

describe('voice: what the model sees', () => {
  it('names positions, bets and watched items by short refs, with money rounded', () => {
    const w = world({ bets: [bet()] })
    const snap = w.snapshot as { positions: { ref: string; symbol: string }[]; bets: { ref: string }[] }
    assert.deepEqual(
      snap.positions.map((p) => [p.ref, p.symbol]),
      [['p1', 'ETH']],
    )
    assert.equal(snap.bets[0]?.ref, 'b1')
    assert.equal(w.positions.get('p1')?.connectionId, 'hl-test')
    assert.ok(w.keyterms.includes('ETH') && w.keyterms.includes('BTC'))
  })

  it('keeps keyterms within ElevenLabs limits, first spelling wins', () => {
    const many = Array.from({ length: 80 }, (_, i) => `COIN${i}`)
    const cleaned = cleanKeyterms(['ETH', 'eth', 'a'.repeat(30), ...many])
    assert.equal(cleaned[0], 'ETH')
    assert.ok(!cleaned.includes('eth'))
    assert.ok(cleaned.every((t) => t.length <= VOICE.keytermMaxChars))
    assert.equal(cleaned.length, VOICE.maxKeyterms)
  })
})

describe('voice: from a reading to a ticket', () => {
  it('"close half my ETH" becomes a 50% close with the card’s own read-back', () => {
    const out = resolveIntent(act('close', 'p1', { percent: 50 }), world(), prices)
    assert.equal(out.kind, 'ticket')
    if (out.kind !== 'ticket') return
    // The exact size the read-back shows is the size that runs.
    assert.deepEqual(out.ticket, {
      kind: 'venue',
      connectionId: 'hl-test',
      action: { instrument: 'ETH', side: 'long', kind: 'close', percent: 50, size: 0.3 },
    })
    assert.equal(out.confirm[0]?.text, 'Close 50% of ETH long')
    assert.equal(out.confirm[1]?.text, '0.3 ETH · ~$930 at market')
    assert.equal(out.target, 'ETH')
  })

  it('takes any whole percent a person says, and all when none is said', () => {
    const third = resolveIntent(act('close', 'p1', { percent: 33.3 }), world(), prices)
    assert.equal(third.kind === 'ticket' && third.label, 'Close 33%')
    const all = resolveIntent(act('close', 'p1'), world(), prices)
    assert.equal(all.kind === 'ticket' && all.label, 'Close position')
    assert.equal(resolveIntent(act('close', 'p1', { percent: 150 }), world(), prices).kind, 'refuse')
  })

  it('refuses a ref that isn’t in the snapshot (a made-up or misheard target)', () => {
    assert.equal(resolveIntent(act('close', 'p9'), world(), prices).kind, 'refuse')
    assert.equal(resolveIntent(act('sell', 'p1'), world(), prices).kind, 'refuse')
  })

  it('refuses read-only apps and the demo', () => {
    assert.equal(resolveIntent(act('close', 'p1'), world({ canTrade: false }), prices).kind, 'refuse')
    const demo = resolveIntent(act('close', 'p1'), world({ readOnly: true }), prices)
    assert.deepEqual(demo, { kind: 'refuse', lines: ['The demo is read-only', 'Link your own to trade'] })
  })

  it('moves margin only on isolated positions, and caps spoken amounts', () => {
    assert.equal(resolveIntent(act('add_margin', 'p1', { usd: 50 }), world(), prices).kind, 'refuse')
    const iso = world({ positions: [position({ marginMode: 'isolated' })] })
    const add = resolveIntent(act('add_margin', 'p1', { usd: 50 }), iso, prices)
    assert.equal(add.kind === 'ticket' && add.ticket.kind === 'venue' && add.ticket.action.kind, 'margin')
    const remove = resolveIntent(act('remove_margin', 'p1'), iso, prices)
    assert.ok(
      remove.kind === 'ticket' &&
        remove.ticket.kind === 'venue' &&
        remove.ticket.action.kind === 'margin' &&
        remove.ticket.action.deltaUsd === -DEFAULT_GLASSES_SETTINGS.presets.marginStepUsd,
    )
    assert.equal(
      resolveIntent(act('add_margin', 'p1', { usd: VOICE.maxUsd + 1 }), iso, prices).kind,
      'refuse',
    )
  })

  it('sets a stop, moves one that exists, and only clears one that exists', () => {
    const set = resolveIntent(act('set_stop', 'p1', { stopPct: 3 }), world(), prices)
    assert.ok(set.kind === 'ticket' && set.confirm[0]?.text === 'Set ETH long stop at $3,007 (3% away)')
    assert.ok(set.kind === 'ticket' && set.verb === 'set stop')
    const stopped = world({ positions: [position({ stopPrice: 2_900 })] })
    const moved = resolveIntent(act('set_stop', 'p1'), stopped, prices)
    assert.ok(
      moved.kind === 'ticket' &&
        moved.verb === 'move stop' &&
        /^Move ETH long stop to/.test(moved.confirm[0]?.text ?? ''),
    )
    assert.equal(resolveIntent(act('clear_stop', 'p1'), world(), prices).kind, 'refuse')
    assert.equal(resolveIntent(act('clear_stop', 'p1'), stopped, prices).kind, 'ticket')
  })

  it('sells or buys more of a bet only where Polymarket trading works', () => {
    const live = world({ bets: [bet()] })
    const sell = resolveIntent(act('sell', 'b1', { percent: 50 }), live, prices)
    assert.ok(sell.kind === 'ticket' && sell.label === 'Sell 50%')
    const buy = resolveIntent(act('buy_more', 'b1'), live, prices)
    assert.ok(
      buy.kind === 'ticket' && buy.label === `Buy $${DEFAULT_GLASSES_SETTINGS.presets.buyMoreUsd} more`,
    )
    const practice = world({ bets: [bet({ mode: 'test' })] })
    assert.equal(resolveIntent(act('sell', 'b1'), practice, prices).kind, 'refuse')
  })
})

describe('voice: alerts and answers', () => {
  it('"alert me if BTC hits 70k" sets a one-time alert above the price now', () => {
    const out = resolveIntent(
      intent({ kind: 'alert', alert: { symbol: 'btc', ref: null, price: 70_000 } }),
      world(),
      prices,
    )
    assert.ok(out.kind === 'ticket' && out.ticket.kind === 'alert')
    if (out.kind !== 'ticket') return
    assert.deepEqual(out.ticket, { kind: 'alert', coin: 'BTC', watchItemId: null, value: 70_000 })
    assert.equal(out.confirm[0]?.text, 'Alert when BTC rises to 70,000')
  })

  it('refuses an alert on a coin Hyperliquid doesn’t list, or at the price now', () => {
    const missing = resolveIntent(
      intent({ kind: 'alert', alert: { symbol: 'NOPE', ref: null, price: 1 } }),
      world(),
      prices,
    )
    assert.equal(missing.kind, 'refuse')
    const same = resolveIntent(
      intent({ kind: 'alert', alert: { symbol: 'BTC', ref: null, price: 64_000 } }),
      world(),
      prices,
    )
    assert.equal(same.kind, 'refuse')
  })

  it('answers in at most two short lines, or looks a price up', () => {
    const long = 'x'.repeat(80)
    const out = resolveIntent(
      intent({ kind: 'answer', lines: ['Open PnL +$70.00', ' ', long, 'extra'] }),
      world(),
      prices,
    )
    assert.ok(out.kind === 'answer' && out.lines.length === 2 && out.lines[0] === 'Open PnL +$70.00')
    assert.ok(out.kind === 'answer' && (out.lines[1]?.length ?? 0) <= 60)
    assert.deepEqual(resolveIntent(intent({ kind: 'answer', priceOf: '$sol' }), world(), prices), {
      kind: 'price',
      symbol: 'SOL',
    })
    assert.deepEqual(resolveIntent(intent({ kind: 'price', priceOf: 'doge' }), world(), prices), {
      kind: 'price',
      symbol: 'DOGE',
    })
    assert.equal(resolveIntent(intent({ kind: 'price', priceOf: null }), world(), prices).kind, 'refuse')
  })

  it('says why when it is unclear, never guessing a trade', () => {
    const out = resolveIntent(
      intent({ kind: 'unclear', lines: ['ETH is on two apps', 'Say which one'] }),
      world(),
      prices,
    )
    assert.deepEqual(out, { kind: 'refuse', lines: ['ETH is on two apps', 'Say which one'] })
    // One line holding two thoughts becomes two lines, not one cut short on the lens.
    assert.deepEqual(
      resolveIntent(
        intent({ kind: 'unclear', lines: ['No piano account here; ask about a coin'] }),
        world(),
        prices,
      ),
      { kind: 'refuse', lines: ['No piano account here', 'Ask about a coin'] },
    )
  })
})

describe('voice: opening, targets, leverage and cancelling', () => {
  it('opens a market long on the app that can open, from the presets when nothing was said', () => {
    const out = resolveIntent(act('open', '', { symbol: 'btc', side: 'long' }), world(), prices)
    assert.equal(out.kind, 'ticket')
    if (out.kind !== 'ticket' || out.ticket.kind !== 'open') return
    const { order } = out.ticket
    const { openMarginUsd, openLeverage, stopDistancePct, targetDistancePct } =
      DEFAULT_GLASSES_SETTINGS.presets
    assert.equal(out.ticket.connectionId, 'hl-test')
    assert.equal(order.sizeUsd, openMarginUsd * openLeverage)
    assert.deepEqual(order.protectPct, { stop: stopDistancePct, target: targetDistancePct })
    assert.ok((order.stop ?? 0) < 64_000 && (order.takeProfit ?? 0) > 64_000)
    assert.match(out.label, /^Long BTC/)
  })

  it('refuses to open with nothing approved, an unknown coin, or too much', () => {
    assert.equal(
      resolveIntent(act('open', '', { symbol: 'BTC', side: 'long' }), world({ canTrade: false }), prices)
        .kind,
      'refuse',
    )
    assert.equal(
      resolveIntent(act('open', '', { symbol: 'NOPE', side: 'short' }), world(), prices).kind,
      'refuse',
    )
    assert.equal(
      resolveIntent(act('open', '', { symbol: 'BTC', side: 'long', usd: 50_000 }), world(), prices).kind,
      'refuse',
    )
  })

  it('sets a target and a leverage on a position, and cancels a waiting order', () => {
    const target = resolveIntent(act('set_target', 'p1', { targetPct: 5 }), world(), prices)
    assert.ok(
      target.kind === 'ticket' && target.ticket.kind === 'venue' && target.ticket.action.kind === 'target',
    )
    const lev = resolveIntent(act('set_leverage', 'p1', { leverage: 10 }), world(), prices)
    assert.ok(lev.kind === 'ticket' && lev.ticket.kind === 'venue' && lev.ticket.action.kind === 'leverage')
    assert.equal(resolveIntent(act('set_leverage', 'p1', { leverage: 500 }), world(), prices).kind, 'refuse')
    assert.equal(resolveIntent(act('cancel_order', 'o9'), world(), prices).kind, 'refuse')
  })

  it('gives the model free-to-trade worked out, so a balance question needs no sums', () => {
    const snap = world().snapshot as { totals: { freeUsd: number | null }; canOpen: boolean }
    assert.equal(snap.totals.freeUsd, 1_000)
    assert.equal(snap.canOpen, true)
  })
})

describe('voice: the app someone names', () => {
  it('hears app names loosely but never takes one app for another', () => {
    assert.deepEqual(spokenApps('how much can I trade on bybit'), ['bybit'])
    assert.deepEqual(spokenApps('long BTC on hyper liquid'), ['hyperliquid'])
    assert.deepEqual(spokenApps('how do I link telegram'), [])
  })

  it('refuses an app that isn’t connected instead of using another one', () => {
    const money = resolveIntent(
      intent({ kind: 'money', app: 'a1' }),
      world(),
      prices,
      'what can I trade on Bybit',
    )
    assert.deepEqual(money, {
      kind: 'refuse',
      lines: ['Bybit isn’t connected here', 'Connect it, or switch Real / Practice'],
    })
    const open = resolveIntent(
      act('open', '', { symbol: 'BTC', side: 'long' }),
      world(),
      prices,
      'long BTC on OKX',
    )
    assert.equal(open.kind, 'refuse')
    const named = resolveIntent(
      intent({ kind: 'money', app: 'a1' }),
      world(),
      prices,
      'how much on Hyperliquid',
    )
    assert.equal(named.kind, 'money')
  })
})
