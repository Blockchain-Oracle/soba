'use client'

import {
  anonymousClient,
  deviceAuthorizationClient,
  emailOTPClient,
  siweClient,
} from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
import { API_ORIGIN } from './config'

/**
 * Auth lives on the API (api.usesoba.xyz); the website is a client of it.
 * Telegram login is a generic OAuth provider, which Better Auth 1.7 exposes
 * through the standard `signIn.social({ provider: 'telegram' })`. Sandbox
 * visitors sign in as guests (`signIn.anonymous()`, plan R5-6).
 */
export const authClient = createAuthClient({
  baseURL: API_ORIGIN,
  fetchOptions: { credentials: 'include' },
  plugins: [emailOTPClient(), deviceAuthorizationClient(), siweClient(), anonymousClient()],
})

/**
 * A sandbox guest (Better Auth `anonymous`): signed in for an hour with a
 * practice account, but not a member. Sign-in still offers to sign up.
 */
export function isGuest(user: object | null | undefined): boolean {
  return (user as { isAnonymous?: boolean | null } | null | undefined)?.isAnonymous === true
}
