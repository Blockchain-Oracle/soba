import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activityStatus, type MoneyState, stateOf, transition, verdict } from './money'

test('a send walks review → sending → done, and a refused or expired review stops there', () => {
  let s: MoneyState = 'draft'
  s = transition(s, { type: 'ready' })
  assert.equal(s, 'review')
  s = transition(s, { type: 'confirm' })
  assert.equal(s, 'sending')
  assert.equal(transition(s, { type: 'confirm' }), 'sending', 'a second confirm sends nothing')
  assert.equal(transition(s, { type: 'answer', answer: { ok: true } }), 'done')
  assert.equal(transition('review', { type: 'expire' }), 'expired')
  assert.equal(transition('expired', { type: 'recheck' }), 'review')
  assert.equal(transition('draft', { type: 'refuse' }), 'refused')
  assert.equal(transition('done', { type: 'cancel' }), 'done')
})

test('no answer in time is Unknown, never failed, and a late answer settles it', () => {
  const unknown = transition('sending', { type: 'timeout' })
  assert.equal(unknown, 'unknown')
  assert.equal(transition(unknown, { type: 'answer', answer: { ok: false, unknown: true } }), 'unknown')
  assert.equal(transition(unknown, { type: 'answer', answer: { ok: true } }), 'done')
  assert.equal(transition(unknown, { type: 'evidence', found: 'resting' }), 'resting')
  assert.equal(transition('sending', { type: 'answer', answer: { ok: false, unknown: true } }), 'unknown')
})

test('answers map to their state: resting, partial, rejected, a wallet signing', () => {
  assert.equal(stateOf({ ok: true, resting: true }), 'resting')
  assert.equal(stateOf({ ok: true, outcome: 'partial' }), 'partial')
  assert.equal(stateOf({ ok: true, outcome: 'rejected' }), 'failed')
  assert.equal(stateOf({ ok: true, pending: true }), 'placed')
  assert.equal(stateOf({ ok: true }, { wallet: true }), 'approved')
  assert.equal(transition('resting', { type: 'fill' }), 'done')
  assert.equal(transition('resting', { type: 'cancel' }), 'cancelled')
})

test('evidence, strongest first: the order by our id beats a position that moved', () => {
  assert.equal(verdict({ order: { status: 'filled' }, position: { before: 0, now: 0 }, sent: 1 }), 'done')
  assert.equal(verdict({ order: { status: 'open' } }), 'resting')
  assert.equal(verdict({ order: { status: 'open', filled: 0.2 }, sent: 1 }), 'partial')
  assert.equal(verdict({ order: { status: 'cancelled', filled: 0 } }), 'failed')
  assert.equal(verdict({ fills: { size: 0.5 }, sent: 0.5 }), 'done')
  assert.equal(verdict({ fills: { size: 0.2 }, sent: 0.5 }), 'partial')
})

test('a position change counts only when it can be this send; "never arrived" waits for the grace', () => {
  assert.equal(
    verdict({ order: { status: 'missing' }, position: { before: 1, now: 1.5 }, sent: 0.5 }),
    'done',
  )
  assert.equal(verdict({ position: { before: 1, now: 1.2 }, sent: 0.5 }), null, 'ambiguous: keep checking')
  assert.equal(
    verdict({ position: { before: 1, now: 0.5 }, sent: 0.5 }),
    null,
    'the wrong way is not this send',
  )
  assert.equal(verdict({ order: { status: 'missing' }, position: { before: 1, now: 1 }, sent: 0.5 }), null)
  assert.equal(
    verdict({ order: { status: 'missing' }, position: { before: 1, now: 1 }, sent: 0.5, graceOver: true }),
    'failed',
  )
  assert.equal(verdict({ answer: { ok: false, unknown: true } }), null)
})

test('Activity keeps a coarse status the old readers know', () => {
  assert.equal(activityStatus('partial'), 'done')
  assert.equal(activityStatus('approved'), 'done')
  assert.equal(activityStatus('unknown'), 'unknown')
  assert.equal(activityStatus('placed'), 'pending')
})
