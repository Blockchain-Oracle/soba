'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createSiweMessage } from 'viem/siwe'
import { useAccount, useSignMessage } from 'wagmi'
import { openWallet } from '@/components/providers/wallet-provider'
import { api, friendlyError, PlainError } from './api'
import { authClient } from './auth-client'
import { shortAddress } from './venues'

/** A sign-in request is good for this long; the server also checks it. */
const MESSAGE_TTL_MS = 10 * 60_000

export type WalletStep = 'idle' | 'connecting' | 'signing' | 'verifying'

/**
 * Sign in with a wallet (or, signed in already, add one to the account).
 * Opens the wallet picker if no wallet is connected, then asks the wallet to
 * sign a Sign-In with Ethereum message on whatever network it is on: no
 * "switch network" step. The server checks the signature and the one-time
 * nonce; sign-in and sign-up are the same action.
 */
export function useWalletSignIn(
  purpose: 'sign-in' | 'link',
  /** Called after every success, whichever way it started (a wallet already connected, or the picker). */
  onDone?: (address: string) => void,
) {
  const { address, chainId, isConnected } = useAccount()
  const { signMessageAsync } = useSignMessage()
  // The page's own view of the session. Better Auth's wallet plugin doesn't
  // refresh it after a sign-in (email codes do), so without this the app
  // still thinks you're signed out and sends you back: the "sign in twice" bug.
  const { refetch: refetchSession } = authClient.useSession()
  const [step, setStep] = useState<WalletStep>('idle')
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  /** Set while the picker is open, so signing starts by itself once a wallet connects. */
  const waiting = useRef(false)

  const sign = useCallback(async (): Promise<boolean> => {
    if (!address || !chainId) return false
    setError(null)
    try {
      setStep('signing')
      const { data: nonceData, error: nonceError } = await authClient.siwe.nonce()
      if (nonceError || !nonceData?.nonce) throw new PlainError('Couldn’t start sign-in. Try again.')
      const now = new Date()
      const message = createSiweMessage({
        domain: window.location.host,
        address,
        chainId,
        nonce: nonceData.nonce,
        uri: window.location.origin,
        version: '1',
        statement: purpose === 'sign-in' ? 'Sign in to Sōba.' : 'Add this wallet to your Sōba account.',
        issuedAt: now,
        expirationTime: new Date(now.getTime() + MESSAGE_TTL_MS),
      })
      const signature = await signMessageAsync({ message })
      setStep('verifying')
      if (purpose === 'sign-in') {
        const { error: verifyError } = await authClient.siwe.verify({ message, signature })
        if (verifyError) throw new PlainError('Sōba couldn’t verify this wallet. Try again.')
        await refetchSession()
      } else {
        const added = await api<{ already?: boolean }>('/api/me/wallets', {
          method: 'POST',
          json: { message, signature },
        })
        // The connected wallet was this account's already: say so, and how to add a different one.
        if (added.already)
          throw new PlainError(
            `${shortAddress(address)} is already on your account. Pick another account in your wallet, then add it.`,
          )
      }
      setFinished(true)
      onDone?.(address)
      return true
    } catch (err) {
      setError(explain(err))
      return false
    } finally {
      setStep('idle')
    }
  }, [address, chainId, purpose, signMessageAsync, refetchSession, onDone])

  /** Connect if needed, then sign. Resolves false while the wallet picker is still open. */
  const start = useCallback(async (): Promise<boolean> => {
    if (isConnected && address) return sign()
    waiting.current = true
    setStep('connecting')
    await openWallet('Connect')
    return false
  }, [isConnected, address, sign])

  // The picker connected a wallet: carry straight on to signing.
  useEffect(() => {
    if (!waiting.current || !isConnected || !address) return
    waiting.current = false
    void sign()
  }, [isConnected, address, sign])

  return { start, step, error, finished, address }
}

function explain(err: unknown): string {
  return friendlyError(err, 'Your wallet couldn’t sign in. Try again, or use email.')
}
