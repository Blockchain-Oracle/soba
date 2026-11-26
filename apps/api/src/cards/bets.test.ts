import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { BetEvent, BetMarket } from '@soba/core'
import { fillFromAsks } from '../market/bets'
import { betPriceMoved, betWords, decodeBet, encodeBet, limitShares, pickSpokenBet } from './bets'

const market: BetMarket = {
  id: '1',
  conditionId: '0x1',
  question: 'Will it rain in London tomorrow?',
  label: null,
  outcomes: [
    { name: 'Yes', tokenId: '11', price: 0.4, buy: 0.41 },
    { name: 'No', tokenId: '22', price: 0.6, buy: 0.61 },
  ],
  acceptingOrders: true,
  closed: false,
  endsAt: null,
  volume24hUsd: 0,
  change24h: null,
  minShares: 5,
  tick: 0.01,
  negRisk: false,
}

describe('market bets from the order book', () => {
  it('walks the cheapest asks first, across levels', () => {
    // $4 at 40¢ buys 10; the next $6 at 50¢ buys 12.
    const q = fillFromAsks(
      [
        { price: 0.5, size: 100 },
        { price: 0.4, size: 10 },
      ],
      10,
    )
    assert.ok(Math.abs((q?.shares ?? 0) - 22) < 1e-9)
    assert.equal(q?.worstPrice, 0.5)
    assert.ok(Math.abs((q?.avgPrice ?? 0) - 10 / 22) < 1e-9)
  })

  it('refuses when the book can’t take the whole bet', () => {
    assert.equal(fillFromAsks([{ price: 0.5, size: 4 }], 10), null)
  })
})

describe('limit bets', () => {
  it('sizes to whole hundredths of a share, never over the dollars', () => {
    assert.deepEqual(limitShares(market, 10, 0.33), { shares: 30.3 })
  })

  it('keeps the price on the market’s step and inside 0–100¢', () => {
    assert.ok('refusal' in limitShares(market, 10, 0.335))
    assert.ok('refusal' in limitShares(market, 10, 0.995))
    assert.ok(!('refusal' in limitShares({ ...market, tick: 0.001 }, 10, 0.335)))
  })

  it('refuses under Polymarket’s smallest size, saying what it costs', () => {
    const r = limitShares(market, 1, 0.5)
    assert.deepEqual(r, { refusal: ["Polymarket's smallest bet here is 5 shares", "That's $2.5 at 50¢"] })
  })

  it('reads back what a limit bet pays', () => {
    const words = betWords(
      {
        slug: 'rain',
        question: market.question,
        outcome: 'Yes',
        tokenId: '11',
        usd: 10,
        tick: 0.01,
        minShares: 5,
        negRisk: false,
        limitPrice: 0.33,
        shares: 30.3,
      },
      null,
      'Polymarket',
    )
    assert.equal(words.label, 'Bet $10 on Yes at 33¢')
    assert.ok(words.confirm.map((l) => l.text).includes('Pays $30.30 if Yes'))
  })

  it('keeps a long question’s read-back to the lens’s four lines', () => {
    const words = betWords(
      {
        slug: 'fed',
        question: 'Will the Fed decrease interest rates by 50+ bps after the December 2026 meeting?',
        outcome: 'Yes',
        tokenId: '11',
        usd: 10,
        tick: 0.01,
        minShares: 5,
        negRisk: false,
      },
      { shares: 16.13, avgPrice: 0.62, worstPrice: 0.62 },
      'Polymarket',
    )
    assert.equal(words.confirm.length, 4)
    assert.ok(words.confirm.at(-1)?.text.endsWith('Polymarket'))
  })
})

const event = (markets: BetMarket[]): BetEvent => ({
  id: 'e',
  slug: 'e',
  title: 'Fed decision in December?',
  image: null,
  endsAt: null,
  volume24hUsd: 0,
  closed: false,
  tags: [],
  markets,
})
const named = (id: string, label: string, names = ['Yes', 'No']): BetMarket => ({
  ...market,
  id,
  label,
  question: label,
  outcomes: names.map((name, i) => ({ name, tokenId: `${id}${i}`, price: 0.5, buy: 0.5 })),
})

describe('spoken bets', () => {
  const fed = event([named('1', '25 bps decrease'), named('2', 'No change'), named('3', '50+ bps decrease')])

  it('finds the market a Yes or No names, else the leading one', () => {
    assert.equal(pickSpokenBet(fed, 'Yes', 'Fed 50 bps decrease')?.tokenId, '30')
    assert.equal(pickSpokenBet(fed, 'No', 'no change in December')?.tokenId, '21')
    assert.equal(pickSpokenBet(fed, 'yes', 'Fed December')?.tokenId, '10')
  })

  it('finds a named side on an outcome, or the market named after it', () => {
    const game = event([named('9', 'Lakers vs Celtics', ['Lakers', 'Celtics'])])
    assert.equal(pickSpokenBet(game, 'Celtics', 'Lakers Celtics')?.tokenId, '91')
    const race = event([named('4', 'Donald Trump'), named('5', 'Gavin Newsom')])
    assert.equal(pickSpokenBet(race, 'Newsom', 'election 2028')?.tokenId, '50')
    assert.equal(pickSpokenBet(race, 'Somebody Else', 'election'), null)
  })

  it('keeps a watched market and bets the side said', () => {
    assert.equal(pickSpokenBet(fed, 'No', '', '20')?.tokenId, '21')
  })
})

describe('lens bet actions', () => {
  it('decode only their own shape and the preset sizes', () => {
    assert.deepEqual(decodeBet(encodeBet('c1', '123', 10)), { connectionId: 'c1', tokenId: '123', usd: 10 })
    assert.equal(decodeBet('bet|c1|123|7'), null)
    assert.equal(decodeBet('bet|c1|abc|10'), null)
    assert.equal(decodeBet('open|c1|BTC|long|10'), null)
  })

  it('send only while the price is about what the review said', () => {
    assert.equal(betPriceMoved(0.5, 0.52), false)
    assert.equal(betPriceMoved(0.5, 0.53), true)
    assert.equal(betPriceMoved(0.04, 0.05), false)
  })
})
