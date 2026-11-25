import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decodeFunctionData, erc20Abi } from 'viem'
import type { ConnectionRow } from '../connections/repo'
import type { ContactRow } from './contacts'
import { caip, chainByKey, chainForMode } from './evm/chains'
import { buildEvmTx } from './evm/walletconnect'
import { amountText, decodeSendAction, sendActionId, sendRoute, sendWords } from './send'
import { commentPayload } from './ton/connect'

const conn = (over: Partial<ConnectionRow>): ConnectionRow =>
  ({
    id: 'c1',
    userId: 'u1',
    venue: 'trust',
    mode: 'live',
    status: 'active',
    accountRef: '0x1111111111111111111111111111111111111111',
    label: null,
    secretId: null,
    meta: {},
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  }) as ConnectionRow

const contact = (over: Partial<ContactRow>): ContactRow =>
  ({
    id: 'k1',
    userId: 'u1',
    name: 'Alice',
    family: 'evm',
    address: '0x2222222222222222222222222222222222222222',
    asset: 'USDC',
    chain: 'base',
    amount: 10,
    createdAt: new Date(),
    ...over,
  }) as ContactRow

describe('wallet sends', () => {
  it('encodes an ERC-20 transfer to the token, not the person', () => {
    const base = chainByKey('base')!
    const tx = buildEvmTx(
      {
        topic: 't',
        from: '0x1111111111111111111111111111111111111111',
        to: '0x2222222222222222222222222222222222222222',
        chainKey: 'base',
        asset: 'USDC',
        amount: 10.5,
        decimals: 6,
      },
      base,
    )
    assert.equal(tx.to, base.tokens.find((t) => t.symbol === 'USDC')!.address)
    assert.equal(tx.value, undefined)
    const call = decodeFunctionData({ abi: erc20Abi, data: tx.data as `0x${string}` })
    assert.equal(call.functionName, 'transfer')
    assert.deepEqual(call.args, ['0x2222222222222222222222222222222222222222', 10_500_000n])
  })

  it('sends the native coin as value', () => {
    const tx = buildEvmTx(
      {
        topic: 't',
        from: '0x1111111111111111111111111111111111111111',
        to: '0x2222222222222222222222222222222222222222',
        chainKey: 'base',
        asset: 'ETH',
        amount: 0.01,
      },
      chainByKey('base')!,
    )
    assert.equal(tx.to, '0x2222222222222222222222222222222222222222')
    assert.equal(BigInt(tx.value!), 10_000_000_000_000_000n)
  })

  it('uses the testnet of a contact’s network in Practice', () => {
    assert.equal(chainForMode('base', 'test')?.key, 'base-sepolia')
    assert.equal(chainForMode('ethereum', 'test')?.key, 'sepolia')
    assert.equal(chainForMode('base', 'live')?.key, 'base')
  })

  it('offers a send only on networks the wallet allowed, and only coins that exist there', () => {
    const allowed = conn({ meta: { chains: [caip(chainByKey('base')!)] } })
    assert.equal(sendRoute(allowed, contact({}))?.chain?.key, 'base')
    assert.equal(sendRoute(allowed, contact({ chain: 'arbitrum' })), null)
    const practice = conn({ mode: 'test', meta: { chains: [caip(chainByKey('base-sepolia')!)] } })
    assert.equal(sendRoute(practice, contact({}))?.chain?.key, 'base-sepolia')
    assert.equal(sendRoute(practice, contact({ asset: 'USDT', chain: 'base' })), null)
    assert.equal(sendRoute(conn({ venue: 'gram' }), contact({})), null)
    assert.deepEqual(
      sendRoute(conn({ venue: 'gram' }), contact({ family: 'ton', asset: 'TON', chain: null })),
      {
        chain: null,
      },
    )
  })

  it('reads back the amount, the network, the person and the wallet', () => {
    const c = conn({ meta: { chains: [caip(chainByKey('base')!)] } })
    const words = sendWords(c, contact({}), chainByKey('base')!)
    assert.equal(words.label, 'Send 10 USDC to Alice')
    assert.deepEqual(words.readBack, [
      'Send 10 USDC on Base?',
      'To Alice 0x2222…2222',
      'Approve in Trust Wallet',
    ])
    assert.equal(amountText(0.1 + 0.2, 'ETH'), '0.3 ETH')
  })

  it('round-trips its action ids', () => {
    assert.deepEqual(decodeSendAction(sendActionId('c1', 'k1')), { connectionId: 'c1', contactId: 'k1' })
    assert.equal(decodeSendAction('close:c1:BTC'), null)
  })

  it('writes a TON text comment as opcode 0 plus the text', () => {
    // Reference BOC from @ton/core for "hello Alice" (TON Connect send payload).
    assert.equal(commentPayload('hello Alice'), 'te6cckEBAQEAEQAAHgAAAABoZWxsbyBBbGljZbCrl6I=')
  })
})
