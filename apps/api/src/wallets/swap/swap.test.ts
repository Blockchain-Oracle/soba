import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lensSwapNetwork, TradeRequestSchema } from '@soba/core'
import { beginCell } from '@ton/core'
import {
  decodeSwap,
  encodeSwap,
  walletLensSwapWords,
  walletSendWords,
  walletSwapWords,
} from '../../cards/swap'
import { riskUsd } from '../../trade/orders'
import { chainByKey } from '../evm/chains'
import {
  approvalTx,
  checkedSwap,
  type EvmQuote,
  evmSwapScope,
  isExactProxyApproval,
  NATIVE,
  UNISWAP_PROXY,
  unitsForUsd,
} from './evm'
import { omnistonMessages } from './ton'

const WALLET = '0x1111111111111111111111111111111111111111' as const
const USDC_SEPOLIA = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' as const
const SEPOLIA_ROUTER = '0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3'
const sepolia = chainByKey('sepolia')!
const baseSepolia = chainByKey('base-sepolia')!

function quote(sellNative: boolean, amountIn = 10n ** 16n): EvmQuote {
  const eth = { symbol: 'ETH', address: NATIVE, decimals: 18 }
  const usdc = { symbol: 'USDC', address: USDC_SEPOLIA, decimals: 6 }
  return {
    sell: sellNative ? eth : usdc,
    buy: sellNative ? usdc : eth,
    amountIn,
    amountOut: 31_000_000n,
    minOut: 30_800_000n,
    gasUsd: 0.02,
    raw: {},
    routing: 'CLASSIC',
  }
}

describe('EVM swap allow-list', () => {
  const ctx = (sellNative: boolean) => ({ chain: sepolia, swapper: WALLET, quote: quote(sellNative) })

  it('passes a native sell to the chain’s Universal Router with the exact value', () => {
    const tx = checkedSwap(
      {
        to: SEPOLIA_ROUTER,
        from: WALLET,
        data: '0x3593564c0000',
        value: String(10n ** 16n),
        chainId: 11155111,
      },
      ctx(true),
    )
    assert.equal(tx.value, 10n ** 16n)
    assert.equal(tx.to, SEPOLIA_ROUTER)
  })

  it('passes a token sell to Uniswap’s proxy with no value', () => {
    const tx = checkedSwap(
      { to: UNISWAP_PROXY, from: WALLET, data: '0xabcdef0100', value: '0', chainId: 11155111 },
      ctx(false),
    )
    assert.equal(tx.value, 0n)
  })

  it('refuses any other contract, chain, sender, value or empty calldata', () => {
    const good = {
      to: SEPOLIA_ROUTER,
      from: WALLET,
      data: '0x3593564c0000',
      value: String(10n ** 16n),
      chainId: 11155111,
    }
    assert.throws(() => checkedSwap({ ...good, to: '0x000000000022D473030F116dDEE9F6B43aC78BA3' }, ctx(true)))
    assert.throws(() => checkedSwap({ ...good, chainId: 1 }, ctx(true)))
    assert.throws(() =>
      checkedSwap({ ...good, from: '0x2222222222222222222222222222222222222222' }, ctx(true)),
    )
    assert.throws(() => checkedSwap({ ...good, value: String(2n * 10n ** 16n) }, ctx(true)))
    assert.throws(() => checkedSwap({ ...good, data: '0x' }, ctx(true)))
    // A token sell must not carry the native coin, nor go to the router directly.
    assert.throws(() => checkedSwap({ ...good, to: UNISWAP_PROXY, value: '5' }, ctx(false)))
    assert.throws(() => checkedSwap({ ...good, value: '0' }, ctx(false)))
  })

  it('knows where token sells work: Sepolia has the proxy, Base Sepolia sells ETH only', () => {
    assert.equal(evmSwapScope(sepolia), 'all')
    assert.equal(evmSwapScope(baseSepolia), 'native')
    assert.equal(evmSwapScope(chainByKey('amoy')!), null)
  })
})

describe('EVM approval', () => {
  it('approves exactly the amount, for the proxy only', () => {
    const tx = approvalTx(WALLET, USDC_SEPOLIA, 25_000_000n)
    assert.equal(tx.to, USDC_SEPOLIA)
    assert.equal(tx.value, 0n)
    assert.ok(isExactProxyApproval(tx, 25_000_000n))
    assert.ok(!isExactProxyApproval(tx, 26_000_000n))
    const unlimited = approvalTx(WALLET, USDC_SEPOLIA, 2n ** 256n - 1n)
    assert.ok(!isExactProxyApproval(unlimited, 25_000_000n))
  })

  it('sizes dollars as coin units, rounded down', () => {
    assert.equal(unitsForUsd(25, 2500, 18), 10n ** 16n)
    assert.equal(unitsForUsd(25, 1, 6), 25_000_000n)
  })
})

describe('TON swap messages', () => {
  it('keeps every Omniston message, in order, with payload and state init as base64', () => {
    const body = beginCell().storeUint(0x25938561, 32).endCell()
    const init = beginCell().storeUint(7, 8).endCell()
    const out = omnistonMessages([
      { targetAddress: 'EQA1', sendAmount: '2100000000', payload: body.toBoc().toString('hex') },
      {
        targetAddress: 'EQA2',
        sendAmount: '260000000',
        payload: body.toBoc().toString('hex'),
        jettonWalletStateInit: init.toBoc().toString('hex'),
      },
    ])
    assert.equal(out.length, 2)
    assert.deepEqual(
      out.map((m) => [m.address, m.amount]),
      [
        ['EQA1', '2100000000'],
        ['EQA2', '260000000'],
      ],
    )
    assert.equal(out[0]?.payload, body.toBoc().toString('base64'))
    assert.equal(out[0]?.stateInit, undefined)
    assert.equal(out[1]?.stateInit, init.toBoc().toString('base64'))
  })
})

describe('wallet words', () => {
  it('reads a token sale back with the quote, the network and both prompts', () => {
    const w = walletSwapWords(
      { sell: 'USDC', buy: 'ETH', amountUsd: 25, network: 'sepolia' },
      { sell: { amount: 25 }, buy: { amount: 0.0101, min: 0.01005 }, prompts: 2, network: 'Sepolia' },
      { quote: 'USDC', wallet: 'Trust Wallet' },
    )
    assert.equal(w.label, 'Buy ETH')
    assert.equal(w.confirm[0]?.text, 'Swap $25 USDC to ETH')
    assert.equal(w.confirm[1]?.text, 'About 0.0101 ETH · min 0.01005')
    assert.equal(w.confirm[2]?.text, 'Trust Wallet · Sepolia')
    assert.equal(w.confirm[3]?.text, 'Approve twice in Trust Wallet')
  })

  it('reads a native sale as the coin amount, approved once', () => {
    const w = walletSwapWords(
      { sell: 'TON', buy: 'USDT', amountUsd: 10, network: 'ton' },
      { sell: { amount: 10.9 }, buy: { amount: 9.97, min: 9.87 }, prompts: 1, network: 'TON' },
      { quote: 'USDT', wallet: 'Gram Wallet' },
    )
    assert.equal(w.label, 'Sell TON')
    assert.equal(w.confirm[0]?.text, 'Swap 10.9 TON to USDT')
    assert.equal(w.confirm[3]?.text, 'Approve in Gram Wallet')
  })

  it('reads a send back with a short address', () => {
    const w = walletSendWords({
      amount: 0.01,
      asset: 'ETH',
      network: 'Base Sepolia',
      to: '0xAbCdEf0123456789abcdef0123456789ABCDEF01',
      wallet: 'Trust Wallet',
    })
    assert.equal(w.confirm[0]?.text, 'Send 0.01 ETH on Base Sepolia')
    assert.equal(w.confirm[1]?.text, 'To 0xAbCd…EF01')
  })

  it('counts a send to someone else against the per-order cap, in full', () => {
    assert.equal(
      riskUsd({
        kind: 'walletSend',
        connectionId: 'c',
        send: { network: 'base', asset: 'ETH', to: '0x', amount: 0.01, valueUsd: 31 },
      }),
      31,
    )
  })

  it('accepts a website send and a wallet swap on a network', () => {
    assert.ok(
      TradeRequestSchema.safeParse({
        kind: 'send',
        connectionId: 'c',
        network: 'base-sepolia',
        asset: 'ETH',
        to: '0xAbCdEf0123456789abcdef0123456789ABCDEF01',
        amount: 0.01,
      }).success,
    )
    assert.ok(
      TradeRequestSchema.safeParse({
        kind: 'swap',
        connectionId: 'c',
        sell: 'USDC',
        buy: 'ETH',
        amountUsd: 25,
        network: 'sepolia',
      }).success,
    )
    assert.ok(
      !TradeRequestSchema.safeParse({
        kind: 'swap',
        connectionId: 'c',
        sell: 'USDC',
        buy: 'ETH',
        amountUsd: 25,
        network: 'Base!',
      }).success,
    )
  })
})

describe('wallet swaps on the lens', () => {
  it('carries the network in the action id, and refuses a tampered one', () => {
    const id = encodeSwap('conn-1', { sell: 'USDC', buy: 'ETH', amountUsd: 25, network: 'sepolia' })
    assert.equal(id, 'swap|conn-1|USDC|ETH|25|sepolia')
    assert.deepEqual(decodeSwap(id)?.order, { sell: 'USDC', buy: 'ETH', amountUsd: 25, network: 'sepolia' })
    assert.equal(decodeSwap('swap|conn-1|USDC|ETH|25|Base Sepolia!'), null)
    assert.equal(decodeSwap('swap|conn-1|USDC|ETH|26|sepolia'), null)
    // Exchange and Hyperliquid ids stay five parts.
    assert.deepEqual(decodeSwap('swap|c|USDC|HYPE|25')?.order, { sell: 'USDC', buy: 'HYPE', amountUsd: 25 })
  })

  it('offers swaps on the network holding the most that can swap', () => {
    const nets = [
      { key: 'sepolia', name: 'Sepolia', quote: 'USDC', coins: ['ETH'], nativeOnly: false },
      { key: 'base-sepolia', name: 'Base Sepolia', quote: 'USDC', coins: ['ETH'], nativeOnly: true },
    ]
    const holdings = [
      { asset: 'ETH', amount: 0.01, valueUsd: 30, network: 'Sepolia' },
      { asset: 'ETH', amount: 0.05, valueUsd: 150, network: 'Base Sepolia' },
      { asset: 'POL', amount: 900, valueUsd: 400, network: 'Polygon Amoy' },
    ]
    assert.equal(lensSwapNetwork(nets, holdings)?.key, 'base-sepolia')
    assert.equal(lensSwapNetwork(nets, []), null)
  })

  it('words a wallet lens swap with the network and its prompts', () => {
    const w = walletLensSwapWords(
      { sell: 'USDC', buy: 'ETH', amountUsd: 25, network: 'sepolia' },
      { quote: 'USDC', price: 2500, wallet: 'Trust Wallet', network: 'Sepolia', prompts: 2 },
    )
    assert.equal(w.label, 'Buy ETH on Sepolia')
    assert.equal(w.confirm[0]?.text, 'Swap $25 USDC to ETH')
    assert.equal(w.confirm[1]?.text, 'About 0.01 ETH')
    assert.equal(w.confirm[3]?.text, 'Approve twice in Trust Wallet')
  })
})
