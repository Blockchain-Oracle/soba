import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { WalletMove, WalletTx } from '@soba/core'
import { withoutSpam } from './history'

const tx = (moves: WalletMove[]): WalletTx => ({
  id: 'w:0x1',
  connectionId: 'w',
  venue: 'trust',
  mode: 'live',
  network: 'Base',
  hash: '0x1',
  at: 0,
  kind: 'in',
  moves,
  counterparty: null,
  valueUsd: null,
  ok: true,
  explorerUrl: null,
})

describe('wallet history spam', () => {
  it('drops dust and look-alike tokens that arrive unasked', () => {
    assert.deepEqual(withoutSpam(tx([{ asset: 'USDC', amount: 0.001, dir: 'in', valueUsd: 0.001 }])), [])
    // "USDC" spelled with Cyrillic and Canadian syllabics letters.
    assert.deepEqual(withoutSpam(tx([{ asset: 'ᑌSDС', amount: 5, dir: 'in', valueUsd: null }])), [])
    assert.deepEqual(withoutSpam(tx([{ asset: '?', amount: 4e7, dir: 'in', valueUsd: null }])), [])
  })

  it('keeps real money in, and everything the wallet sends', () => {
    assert.equal(withoutSpam(tx([{ asset: 'USDC', amount: 25, dir: 'in', valueUsd: 25 }])).length, 1)
    const sent = withoutSpam(tx([{ asset: 'ᑌSDС', amount: 1, dir: 'out', valueUsd: null }]))
    assert.equal(sent[0]?.kind, 'out')
  })
})
