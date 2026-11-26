import assert from 'node:assert/strict'
import { test } from 'node:test'

test('the connection router loads with the installed SDK runtime exports', async () => {
  // Type declarations can expose names absent from the SDK's JavaScript exports.
  // Load the same router the production entrypoint imports, without starting jobs.
  const { connections } = await import('./connections')
  assert.ok(connections.routes.some((route) => route.path === '/:id/polymarket/session/activate'))
})
