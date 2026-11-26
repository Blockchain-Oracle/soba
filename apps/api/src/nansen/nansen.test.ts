import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { describe, it } from 'node:test'
import { compactUsd } from '@soba/glass-format'

// The webhook secret is read from the environment when env.ts loads.
process.env.NANSEN_WEBHOOK_SECRET = 'test-secret-0123456789'
const { signatureValid } = await import('./alerts')
const { contextLines } = await import('./context')
const { parseDelivery, walletMoveWords } = await import('./move')

const eth = {
  symbol: 'ETH',
  asOf: 0,
  perp: {
    volumeUsd: 877_292_552,
    pressureUsd: -31_490_379,
    traders: 8_513,
    fundingAnnual: 0.1095,
    openInterestUsd: 1_020_077_478,
    priceChange: -0.0178,
  },
  flow: { exchangeNetUsd: 62_521_606, whaleNetUsd: -300_000 },
}

describe('nansen', () => {
  it('writes big money short', () => {
    assert.equal(compactUsd(1_020_077_478), '$1.02B')
    assert.equal(compactUsd(-31_490_379), '$31.5M')
    assert.equal(compactUsd(139_395), '$139K')
    assert.equal(compactUsd(820.4), '$820')
  })

  it('fits a coin’s last 24 hours in four lens lines', () => {
    const lines = contextLines(eth)
    assert.deepEqual(
      lines.map((l) => l.text),
      [
        'Sells > buys $31.5M · 8.5K traders',
        'Open interest $1.02B · funding +10.9%/yr',
        '$62.5M into exchanges · whales cut $300K',
        'price ▼1.8% in 24h',
      ],
    )
    assert.equal(lines[0]?.tone, 'bright')
    // A coin Nansen can't trace on-chain (BTC) has no money line.
    assert.equal(contextLines({ ...eth, flow: null }).length, 3)
    // On-chain only, no Hyperliquid market: just the money line.
    assert.deepEqual(
      contextLines({ ...eth, perp: null }).map((l) => l.text),
      ['$62.5M into exchanges · whales cut $300K'],
    )
  })

  it('accepts only deliveries signed with Sōba’s secret', () => {
    const body = '{"alert":"x"}'
    const good = `sha256=${createHmac('sha256', 'test-secret-0123456789').update(body).digest('hex')}`
    assert.equal(signatureValid(body, good), true)
    assert.equal(signatureValid(body, good.replace(/.$/, '0')), false)
    assert.equal(signatureValid(`${body} `, good), false)
    assert.equal(signatureValid(body, undefined), false)
  })

  it('says what moved, which way and where', () => {
    const words = walletMoveWords({
      direction: 'in',
      symbol: 'ETH',
      amount: 1.2,
      valueUsd: 3840,
      chain: 'base',
      txHash: '0x1',
    })
    assert.deepEqual(words.lines, ['Received 1.2 ETH', '$3,840', 'on Base'])
    assert.equal(words.summary, 'Received 1.2 ETH · $3,840 · Base')
    const out = walletMoveWords({
      direction: 'out',
      symbol: 'USDC',
      amount: null,
      valueUsd: null,
      chain: null,
      txHash: null,
    })
    assert.deepEqual(out.lines, ['Sent USDC'])
  })

  it('reads Nansen’s alert deliveries (real shapes, 2026-11-25), never its wallet labels', () => {
    const tx = `0x${'c4d3'.repeat(16)}`
    const delivery = (line: string) => ({
      alert: { id: 'alert-1', name: 'Sōba · Trust 0x6781…6a83', type: 'common-token-transfer' },
      event: { chain: 'ethereum', timestamp: '2026-11-25 10:00:23', signature: null, source: 'aggregation' },
      message: `🚨 *Smart Alert: Sōba*\n${line}\n#Ethereum | [Txn](https://etherscan.io/tx/${tx}?chain=ethereum) | [Profiler](https://app.nansen.ai/profiler)\n`,
    })
    const received = parseDelivery(
      delivery(
        '📥 [🏦 Some Label](https://app.nansen.ai/profiler?address=0x6781) received 7.31M #USDT ($7.28M) from [🏦 Other](https://app.nansen.ai/profiler?address=0x690c) @ $1',
      ),
    )
    assert.deepEqual(received, {
      key: `nansen:alert-1:${tx}:USDT:in`,
      alertId: 'alert-1',
      direction: 'in',
      symbol: 'USDT',
      amount: 7_310_000,
      valueUsd: 7_280_000,
      chain: 'ethereum',
      txHash: tx,
    })
    const sent = parseDelivery(
      delivery(
        '📤 [🤖 🏦 Label](https://x) sent 1,250.5 #ETH ($3.9K) to [0x8f8a...8ab0](https://y) @ $3,120',
      ),
    )
    assert.equal(sent?.direction, 'out')
    assert.equal(sent?.amount, 1250.5)
    assert.equal(sent?.valueUsd, 3900)
    assert.equal(sent?.symbol, 'ETH')
    // The labels never reach what Sōba shows.
    assert.ok(!JSON.stringify(walletMoveWords(received as NonNullable<typeof received>)).includes('Label'))
    assert.equal(parseDelivery({ hello: 'world' }), null)
    assert.equal(parseDelivery(delivery('🔁 [x](y) swapped 1 #A for 2 #B')), null)
  })
})
