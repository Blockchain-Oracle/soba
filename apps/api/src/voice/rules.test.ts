import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_GLASSES_SETTINGS, type Portfolio, type Shortcut } from '@soba/core'
import type { Intent, RuleIntent } from './intent'
import { buildWorld, resolveIntent } from './world'

/** Shortcuts by voice (plan §R5.5): what the model reads becomes a checked rule, or a plain no. */

const portfolio: Portfolio = {
  mode: 'test',
  demo: false,
  totals: { valueUsd: 0, pnlUsd: 0, positions: 0, predictions: 0, apps: 0 },
  connections: [],
  asOf: 0,
}

const protect: Shortcut = {
  id: 'sc-1',
  name: 'Protect positions',
  when: { k: 'liq', below: 5 },
  do: { k: 'close', pct: 50 },
  repeat: true,
  cooldownMin: 5,
  askOn: 'first',
  on: true,
  source: 'template',
  createdAt: 0,
  firedAt: null,
}

const world = buildWorld({
  portfolio,
  watchlist: [],
  quotes: new Map(),
  shortcuts: [],
  rules: [protect],
  presets: DEFAULT_GLASSES_SETTINGS.presets,
  readOnly: false,
})

const blank: RuleIntent = {
  op: 'make',
  ref: null,
  name: null,
  when: null,
  value: null,
  above: null,
  coin: null,
  side: null,
  minutes: null,
  phrase: null,
  do: null,
  amount: null,
  direction: null,
  to: null,
  which: null,
  once: null,
}

const said = (rule: Partial<RuleIntent>) =>
  resolveIntent(
    {
      kind: 'rule',
      lines: [],
      priceOf: null,
      action: null,
      alert: null,
      app: null,
      pause: null,
      help: null,
      rule: { ...blank, ...rule },
    } as Intent,
    world,
    () => 3000,
  )

describe('shortcuts by voice', () => {
  it('reads “when ETH liq is under 5%, close half” into the rule, read back before saving', () => {
    const outcome = said({ when: 'liq', value: 5, coin: 'eth', do: 'close', amount: 50 })
    assert.equal(outcome.kind, 'ticket')
    if (outcome.kind !== 'ticket' || outcome.ticket.kind !== 'rule') return
    // As stored (JSON): unset scope fields simply aren't there.
    assert.deepEqual(JSON.parse(JSON.stringify(outcome.ticket.rule.when)), {
      k: 'liq',
      below: 5,
      coin: 'ETH',
    })
    assert.deepEqual(outcome.ticket.rule.do, { k: 'close', pct: 50 })
    assert.equal(outcome.confirm[0]?.text, 'When ETH liq under 5%')
  })

  it('says no, in plain words, to a rule that can’t work', () => {
    // Near liquidation a position is losing: a stop at entry is on the wrong side.
    const outcome = said({ when: 'liq', value: 5, do: 'stopToEntry' })
    assert.equal(outcome.kind, 'refuse')
    // A price line needs its price.
    assert.equal(said({ when: 'price', coin: 'BTC', above: true, do: 'notify' }).kind, 'refuse')
  })

  it('switches one of the listed rules by its ref', () => {
    const outcome = said({ op: 'off', ref: 'r1' })
    assert.equal(outcome.kind, 'ticket')
    if (outcome.kind !== 'ticket') return
    assert.deepEqual(outcome.ticket, { kind: 'ruleSwitch', id: 'sc-1', name: 'Protect positions', on: false })
    assert.equal(said({ op: 'on', ref: 'r1' }).kind, 'refuse', 'already on')
  })
})
