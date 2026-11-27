import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { MoneyBook, MoneyOutcome, MoneySpec } from './book'
import { runMoney } from './pipeline'

/** Short timings: 40 ms for an answer, checks every 10 ms, "never arrived" after 60 ms. */
const fast = { answerMs: 40, checkEveryMs: 10, missingGraceMs: 60, giveUpMs: 400 }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** An Activity in memory, and what the user was told later. */
function book() {
  const rows = new Map<string, { status: string; summary: string; detail: Record<string, unknown> }>()
  const told: MoneyOutcome[] = []
  const holds = new Set<string>()
  const b: MoneyBook = {
    log: async (row) => {
      const id = `r${rows.size + 1}`
      rows.set(id, { status: row.status, summary: row.summary, detail: row.detail })
      return id
    },
    update: async (id, change) => {
      const row = rows.get(id)
      if (!row) return false
      rows.set(id, { ...row, ...change, detail: { ...row.detail, ...(change.detail ?? {}) } })
      return true
    },
    changed: () => {},
    hold: (key) => holds.add(key),
    release: (key) => holds.delete(key),
    settled: (outcome) => told.push(outcome),
  }
  return { b, rows, told, holds }
}

const spec = (send: MoneySpec['send'], more: Partial<MoneySpec> = {}): MoneySpec => ({
  conn: { id: 'c1', venue: 'bybit', mode: 'test' },
  app: 'Bybit',
  kind: 'open',
  label: 'Long BTC 5x · $250',
  instrument: 'BTC',
  clientRef: 'ref',
  detail: {},
  send,
  ...more,
})

test('an answer in time settles the row it wrote first', async () => {
  const { b, rows } = book()
  const out = await runMoney(
    spec(async () => ({ ok: true, headline: 'Opened 0.004 BTC long' })),
    b,
    fast,
  )
  assert.equal(out.state, 'done')
  assert.equal(rows.get(out.record!)?.status, 'done')
  assert.equal(rows.get(out.record!)?.detail.clientRef, 'ref')
})

test('no answer in time is Unknown; the late answer turns it to Done in place, and the coin is free again', async () => {
  const { b, rows, told, holds } = book()
  const out = await runMoney(
    spec(async () => {
      await wait(80)
      return { ok: true, headline: 'Opened 0.004 BTC long' }
    }),
    b,
    fast,
  )
  assert.equal(out.state, 'unknown')
  assert.equal(out.result.unknown, true)
  assert.equal(rows.get(out.record!)?.status, 'unknown')
  assert.ok(holds.has('c1:BTC'), 'new BTC orders wait while it is checked')
  await wait(120)
  assert.equal(rows.get(out.record!)?.status, 'done')
  assert.equal(told[0]?.state, 'done')
  assert.equal(holds.size, 0)
})

test('a dropped connection is settled by the account: the order found by our id', async () => {
  const { b, rows, told } = book()
  const out = await runMoney(
    spec(async () => ({ ok: false, unknown: true, headline: 'No answer from Bybit' }), {
      evidence: async () => ({ order: { status: 'filled', filled: 0.004 }, sent: 0.004 }),
    }),
    b,
    fast,
  )
  assert.equal(out.state, 'unknown')
  await wait(60)
  assert.equal(told[0]?.state, 'done')
  assert.equal(rows.get(out.record!)?.detail.settledBy, 'account')
})

test('an order the app never saw is "not sent" only after the grace', async () => {
  const { b, told } = book()
  const sentAt = Date.now()
  await runMoney(
    spec(async () => ({ ok: false, unknown: true, headline: 'No answer from Bybit' }), {
      evidence: async () => ({ order: { status: 'missing' }, position: { before: 0, now: 0 }, sent: 0.004 }),
    }),
    b,
    fast,
  )
  await wait(150)
  assert.equal(told[0]?.state, 'failed')
  assert.equal(told[0]?.result.headline, 'Not sent')
  assert.ok(Date.now() - sentAt >= fast.missingGraceMs)
})
