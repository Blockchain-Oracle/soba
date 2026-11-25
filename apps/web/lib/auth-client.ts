'use client'

import { deviceAuthorizationClient, emailOTPClient, siweClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
import { API_ORIGIN } from './config'

/**
 * Auth lives on the API (api.usesoba.xyz); the website is a client of it.
 * Telegram login is a generic OAuth provider, which Better Auth 1.7 exposes
 * through the standard `signIn.social({ provider: 'telegram' })`.
 */
export const authClient = createAuthClient({
  baseURL: API_ORIGIN,
  fetchOptions: { credentials: 'include' },
  plugins: [emailOTPClient(), deviceAuthorizationClient(), siweClient()],
})
