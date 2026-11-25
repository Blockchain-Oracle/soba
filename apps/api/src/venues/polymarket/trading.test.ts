import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { builderApiKey } from '@polymarket/client/node'
import { builderHeaders, isBuilderSignable } from './trading'

describe('builder signing', () => {
  it('signs only session-key and gasless-setup calls', () => {
    assert.equal(isBuilderSignable('POST', '/v1/session-signers/authorizations'), true)
    assert.equal(isBuilderSignable('post', '/v1/session-signers/revocations'), true)
    assert.equal(isBuilderSignable('POST', '/submit'), true)
    assert.equal(isBuilderSignable('POST', '/v1/account/withdraw'), false)
    assert.equal(isBuilderSignable('GET', '/v1/session-signers/authorizations'), false)
    assert.equal(isBuilderSignable('POST', '/submit/../v1/account/withdraw'), false)
  })

  it("produces exactly the SDK's own builder headers", async () => {
    // Dummy credentials: the point is that our remote signer and the SDK agree byte for byte.
    const creds = {
      key: 'key-123',
      secret: Buffer.from('not-a-real-secret').toString('base64'),
      passphrase: 'pass',
    }
    const body = JSON.stringify({ hello: 'world' })
    const sdk = builderApiKey(creds) as unknown as {
      authorize: (r: { method: string; path: string; body: string }) => Promise<Record<string, string>>
    }
    const before = Date.now()
    const theirs = await sdk.authorize({ method: 'POST', path: '/submit', body })
    const ours = await builderHeaders(
      creds,
      'POST',
      '/submit',
      body,
      Number(theirs.POLY_BUILDER_TIMESTAMP) * 1000,
    )
    assert.ok(Number(theirs.POLY_BUILDER_TIMESTAMP) >= Math.floor(before / 1000) - 1)
    assert.deepEqual(ours, theirs)
  })
})
