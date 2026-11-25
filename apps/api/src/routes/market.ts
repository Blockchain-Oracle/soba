import { Hono } from 'hono'
import { nansenAvailable } from '../nansen/client'
import { coinContext } from '../nansen/context'
import { clientIp, rateLimiter } from '../net/client-ip'

/**
 * A coin's last 24 hours from Nansen, for the website's position detail (signed
 * in or the public demo). Public, so it is rate-limited per visitor; answers
 * are cached and shared per coin, and the server's daily credit budget caps
 * what any visitor can spend.
 */
export const market = new Hono()

/** Opening position details is a human pace: 30 a minute is plenty. */
const allowed = rateLimiter(30, 60_000)
/** Hyperliquid coin names: "ETH", "kPEPE", "1000BONK". */
const SYMBOL = /^[A-Za-z0-9]{1,16}$/

market.get('/:symbol', async (c) => {
  if (!nansenAvailable()) return c.json({ available: false, context: null })
  if (!allowed(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const symbol = c.req.param('symbol')
  if (!SYMBOL.test(symbol)) return c.json({ error: 'Unknown coin.' }, 400)
  const context = await coinContext(symbol)
  return c.json({ available: true, context })
})
