import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askWhere, ShortcutRuleSchema } from './shortcuts'

test('a trade request asks where its shortcut says', () => {
  assert.deepEqual(askWhere('first', true), { lens: true, telegram: false })
  assert.deepEqual(askWhere('first', false), { lens: false, telegram: true })
  assert.deepEqual(askWhere('both', true), { lens: true, telegram: true })
  assert.deepEqual(askWhere('both', false), { lens: false, telegram: true })
  assert.deepEqual(askWhere('telegram', true), { lens: false, telegram: true })
  assert.deepEqual(askWhere('glasses', false), { lens: false, telegram: false })
})

test('shortcuts saved before the setting existed ask as they always did', () => {
  const old = ShortcutRuleSchema.parse({
    name: 'Protect',
    when: { k: 'liq', below: 5 },
    do: { k: 'close', pct: 50 },
  })
  assert.equal(old.askOn, 'first')
})
