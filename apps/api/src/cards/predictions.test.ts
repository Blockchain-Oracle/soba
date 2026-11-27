import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PredictionPosition } from '../venues/types'
import { decodeAction } from './positions'
import { decodePredictionAction, encodePredictionAction, endsLabel, predictionCard } from './predictions'

const TOKEN = '71321045679252212594626385532706912750332728571942532289631379312455583992563'
const NOW = Date.UTC(2026, 10, 24, 12)

function holding(overrides: Partial<PredictionPosition> = {}): PredictionPosition {
  return {
    connectionId: 'conn-1',
    venue: 'polymarket',
    mode: 'live',
    tokenId: TOKEN,
    conditionId: '0xabc',
    title: 'Will the Fed cut rates in December?',
    slug: 'fed-december',
    outcome: 'Yes',
    shares: 40,
    avgPrice: 0.58,
    price: 0.62,
    valueUsd: 24.8,
    costUsd: 23.2,
    pnlUsd: 1.6,
    pnlPct: 1.6 / 23.2,
    endsAt: Date.UTC(2026, 11, 10),
    redeemable: false,
    canTrade: true,
    asOf: NOW,
    ...overrides,
  }
}

describe('prediction action ids', () => {
  it('round-trips the presets', () => {
    for (const action of [
      { kind: 'sell', tokenId: TOKEN, percent: 50 },
      { kind: 'sell', tokenId: TOKEN, percent: 100 },
      { kind: 'buy', tokenId: TOKEN, usd: 10 },
    ] as const) {
      assert.deepEqual(decodePredictionAction(encodePredictionAction('conn-1', action)), {
        connectionId: 'conn-1',
        action,
      })
    }
  })
  it('refuses sizes that are not presets, so a tampered id cannot place an odd order', () => {
    assert.equal(decodePredictionAction(`conn-1|psell|${TOKEN}|37`), null)
    assert.equal(decodePredictionAction(`conn-1|pbuy|${TOKEN}|1000`), null)
  })
  it('refuses a token id that is not a number and unknown kinds', () => {
    assert.equal(decodePredictionAction('conn-1|psell|ETH|50'), null)
    assert.equal(decodePredictionAction(`conn-1|pdrain|${TOKEN}|50`), null)
  })
  it('never collides with perp action ids', () => {
    const id = encodePredictionAction('conn-1', { kind: 'sell', tokenId: TOKEN, percent: 50 })
    assert.equal(decodeAction(id), null)
  })
})

describe('prediction card', () => {
  it("keeps the whole question first, then the outcome, its price and the holding's return", () => {
    const card = predictionCard(holding(), NOW)
    assert.equal(card.kind, 'prediction')
    assert.equal(card.title, 'Bet')
    assert.equal(card.body[0]?.text, 'Will the Fed cut rates in December?')
    assert.equal(card.body[1]?.text, 'Yes 62¢ · P/L +6.9%')
    assert.equal(card.body[2]?.text, '40 shares · ends 10 Dec')
    assert.deepEqual(
      card.actions.map((a) => a.label),
      ['Sell 50%', 'Sell all', 'Buy $10 more'],
    )
  })
  it('reads back the question, what will be sold and where', () => {
    const half = predictionCard(holding(), NOW).actions[0]
    assert.deepEqual(
      half?.confirm.map((l) => l.text),
      [
        'Will the Fed cut rates in December?',
        'Sell 50%: 20 Yes shares',
        'About 62¢ each · ~$12.40',
        'Polymarket',
      ],
    )
  })
  it('offers no trades without a trading key, in Test mode, or on a won market', () => {
    assert.equal(predictionCard(holding({ canTrade: false }), NOW).actions.length, 0)
    assert.equal(predictionCard(holding({ mode: 'test' }), NOW).actions.length, 0)
    const won = predictionCard(holding({ redeemable: true, price: 1 }), NOW)
    assert.equal(won.actions.length, 0)
    assert.equal(won.body[3]?.text, 'Won · claim it on the website')
  })
  it('cuts a question past two lines visibly, so the outcome, price and reason still show', () => {
    const title =
      'Will the Federal Reserve announce an emergency cut of at least fifty basis points before the end of December?'
    const card = predictionCard(holding({ title }), NOW)
    const lines = card.body.map((l) => l.text)
    assert.equal(lines.length, 4)
    assert.match(lines[1]!, /\.\.\.$/)
    assert.equal(lines[2], 'Yes 62¢ · P/L +6.9%')
    assert.equal(lines[3], 'Long question: trade on the website')
    for (const line of lines) assert.ok(line.length <= 40, line)
    assert.equal(card.actions.length, 0)
  })
  it('says when a market ends soon', () => {
    assert.equal(endsLabel(NOW + 5 * 60 * 60 * 1000, NOW), 'ends in 5h')
    assert.equal(endsLabel(NOW - 1000, NOW), 'awaiting result')
    assert.equal(endsLabel(null, NOW), null)
  })
})
