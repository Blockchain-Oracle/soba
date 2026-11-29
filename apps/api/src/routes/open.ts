import { Hono } from 'hono'
import { setSignedCookie } from 'hono/cookie'
import { auth } from '../auth'
import { env } from '../env'
import { consumeJoinCode } from '../gateway/join'
import { isGuest } from '../sandbox/limits'
import { isAnonymousUser } from '../telegram/repo'

/**
 * A demo account started somewhere else (the Telegram bot's Try free), opened
 * on the website: the link carries a single-use join code, and this browser
 * signs in as that demo account and lands on its glasses. Only demo accounts
 * open this way, and a browser already signed in to a member's account stays
 * theirs.
 */
export const openRoutes = new Hono()

openRoutes.get('/:code', async (c) => {
  const web = env.WEB_ORIGIN.replace(/\/$/, '')
  const current = await auth.api.getSession({ headers: c.req.raw.headers })
  if (current && !isGuest(current.user)) return c.redirect(`${web}/app`)
  const userId = consumeJoinCode(c.req.param('code'))
  if (!userId || !(await isAnonymousUser(userId))) return c.redirect(`${web}/try`)
  const ctx = await auth.$context
  const created = await ctx.internalAdapter.createSession(userId)
  const cookie = ctx.authCookies.sessionToken
  // Better Auth's own cookie, signed the way it signs it (value.signature), so the website reads it as usual.
  // Its name already carries any __Secure- prefix, so no prefix option is passed on.
  const { prefix: _prefix, ...attributes } = cookie.attributes
  await setSignedCookie(c, cookie.name, created.token, ctx.secret, {
    ...attributes,
    maxAge: ctx.sessionConfig.expiresIn,
  } as Parameters<typeof setSignedCookie>[4])
  return c.redirect(`${web}/app`)
})
