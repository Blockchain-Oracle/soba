import { Hono } from 'hono'
import { z } from 'zod'
import { env } from '../env'
import { clientIp, rateLimiter } from '../net/client-ip'

/**
 * Asking for Sōba's Even Hub Beta. Until Even's review lists Sōba in Even Hub,
 * a G2 owner installs it as a Beta tester, and only the app's owner can invite
 * testers (by the email of their Even account). The request is emailed to
 * BETA_INBOX; the invite itself comes from Even.
 */
export const beta = new Hono()

const perVisitor = rateLimiter(3, 60 * 60_000)
const BetaSchema = z.object({ email: z.email().max(254) })

beta.post('/', async (c) => {
  if (!perVisitor(clientIp(c)))
    return c.json({ error: 'Already asked. Check your inbox for Even’s invite.' }, 429)
  const body = BetaSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Type the email of your Even Realities account.' }, 400)
  if (!env.RESEND_API_KEY || !env.BETA_INBOX)
    return c.json({ error: 'Beta requests are closed right now. Message @soba1_bot instead.' }, 503)
  const email = body.data.email.trim().toLowerCase()
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [env.BETA_INBOX],
      subject: `Sōba Beta request: ${email}`,
      text: `Add this Even account to Sōba's Beta testers:\n\n${email}\n\nevenhub testers add ${email}`,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!response?.ok) return c.json({ error: 'That didn’t go through. Try again in a minute.' }, 502)
  return c.json({ ok: true })
})
