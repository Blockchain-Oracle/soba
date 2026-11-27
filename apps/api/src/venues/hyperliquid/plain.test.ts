import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HL_NOT_APPROVED, plain } from './open'

test('an unapproved key reads as not approved, never as expired; other "does not exist" stays as said', () => {
  assert.equal(
    plain('User or API Wallet 0x083f876a15f2babd27e579cbdacfb248a6ef931b does not exist.'),
    HL_NOT_APPROVED,
  )
  assert.equal(plain('Order does not exist'), 'Order does not exist')
})
