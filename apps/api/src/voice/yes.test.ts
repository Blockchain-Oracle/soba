import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isSpokenYes } from './yes'

describe('a spoken yes', () => {
  it('is a short affirmation on its own', () => {
    for (const said of [
      'Yes',
      'yes.',
      'Yeah!',
      'okay',
      'Yes please',
      'do it',
      'Send it now',
      'go ahead',
      'Confirm',
    ])
      assert.equal(isSpokenYes(said), true, said)
  })

  it('is never part of a longer command, or a no', () => {
    for (const said of [
      'yes close half my SOL',
      'no',
      'not yet',
      'yes but smaller',
      'send 50 to Mum',
      'what is BTC at',
    ])
      assert.equal(isSpokenYes(said), false, said)
  })
})
