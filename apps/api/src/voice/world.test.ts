import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_GLASSES_SETTINGS, type Portfolio, VOICE, type WatchItem } from '@soba/core'
import type { Position, PredictionPosition } from '../venues/types'
import type { Intent } from './intent'
import { cleanKeyterms } from './stt'
import { buildWorld, resolveIntent, type VoiceWorld } from './world'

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
    canTrade: opts.canTrade ?? true,
    positions: positions.filter((p) => p.connectionId === id),
    predictions: bets.filter((b) => b.connectionId === id),
    holdings: [],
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
  alert: null,
  ...over,
})

const act = (
  verb: NonNullable<Intent['action']>['verb'],
  ref: string,
  more: Partial<NonNullable<Intent['action']>> = {},
) => intent({ action: { verb, ref, percent: null, usd: null, stopPct: null, ...more } })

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
    assert.deepEqual(out.ticket, {
      kind: 'venue',
      connectionId: 'hl-test',
      action: { instrument: 'ETH', side: 'long', kind: 'close', percent: 50 },
    })
    assert.equal(out.confirm[0]?.text, 'Close 50% of ETH long 5x')
    assert.match(out.confirm[1]?.text ?? '', /^0\.3 ETH at market/)
  })

  it('takes any whole percent a person says, and all when none is said', () => {
    const third = resolveIntent(act('close', 'p1', { percent: 33.3 }), world(), prices)
    assert.equal(third.kind === 'ticket' && third.label, 'Close 33%')
    const all = resolveIntent(act('close', 'p1'), world(), prices)
    assert.equal(all.kind === 'ticket' && all.label, 'Close all')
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

  it('sets a stop once, and only clears one that exists', () => {
    const set = resolveIntent(act('set_stop', 'p1', { stopPct: 3 }), world(), prices)
    assert.ok(set.kind === 'ticket' && set.confirm[0]?.text === 'Stop ETH long 5x at 3,007')
    const stopped = world({ positions: [position({ stopPrice: 2_900 })] })
    assert.equal(resolveIntent(act('set_stop', 'p1'), stopped, prices).kind, 'refuse')
    assert.equal(resolveIntent(act('clear_stop', 'p1'), world(), prices).kind, 'refuse')
    assert.equal(resolveIntent(act('clear_stop', 'p1'), stopped, prices).kind, 'ticket')
  })

  it('sells or buys more of a bet only where Polymarket trading works', () => {
    const live = world({ bets: [bet()] })
    const sell = resolveIntent(act('sell', 'b1', { percent: 50 }), live, prices)
    assert.ok(sell.kind === 'ticket' && sell.label === 'Sell half')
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
