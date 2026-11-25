'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { polygon } from 'viem/chains'
import { useAccount, useSwitchChain, useWalletClient } from 'wagmi'
import { openWallet } from '@/components/providers/wallet-provider'
import { CommandButton } from '@/components/ui/command-button'
import { api, type ConnectionDto, friendlyError, PlainError } from '@/lib/api'
import { API_ORIGIN } from '@/lib/config'
import { shortAddress } from '@/lib/venues'

type Step = 'idle' | 'region' | 'preparing' | 'signing-in' | 'authorising' | 'verifying' | 'revoking'

const STEP_LABEL: Record<Step, string> = {
  idle: '',
  region: 'Checking Polymarket allows trading where you are…',
  preparing: 'Preparing a trading key…',
  'signing-in': 'Sign in to Polymarket in your wallet…',
  authorising: 'Approve the trading key in your wallet…',
  verifying: 'Checking with Polymarket…',
  revoking: 'Revoke the trading key in your wallet…',
}

/** Polymarket's own answer for the visitor's IP: trading isn't allowed everywhere. */
async function visitorRegion(): Promise<{ blocked: boolean; country?: string }> {
  const response = await fetch('https://polymarket.com/api/geoblock')
  return (await response.json()) as { blocked: boolean; country?: string }
}

/**
 * Turns Polymarket trading from the glasses on or off for one connection. On:
 * the account owner's wallet authorises a trade-only session key Sōba made
 * (it can never withdraw; it expires in 180 days). Off: the wallet revokes it
 * on Polymarket and Sōba deletes its copy.
 */
export function PolymarketTrading({ connection }: { connection: ConnectionDto }) {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const { switchChainAsync } = useSwitchChain()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<string | null>(null)

  const on = connection.meta.sessionStatus === 'active'
  const account = connection.accountRef
  const signer = typeof connection.meta.signer === 'string' ? connection.meta.signer : null
  const busy = step !== 'idle'

  /** The owner's own Polymarket client: their wallet signs; Sōba's server adds builder headers. */
  async function ownerClient() {
    if (!walletClient) throw new PlainError('Connect your wallet first.')
    await switchChainAsync({ chainId: polygon.id })
    const [{ createSecureClient, remoteBuilderSigning }, { signerFrom }] = await Promise.all([
      import('@polymarket/client'),
      import('@polymarket/client/viem'),
    ])
    setStep('signing-in')
    return createSecureClient({
      signer: signerFrom(walletClient),
      // Always the account we read: otherwise the SDK would use (and could
      // create) a new Deposit Wallet instead of the one holding the positions.
      wallet: account,
      apiKey: remoteBuilderSigning({
        url: `${API_ORIGIN}/api/connections/polymarket/builder-sign`,
        credentials: 'include',
      }),
    })
  }

  async function turnOn() {
    setError(null)
    let prepared = false
    try {
      setStep('region')
      const region = await visitorRegion()
      if (region.blocked) {
        throw new PlainError(
          region.country
            ? `Polymarket doesn’t allow trading from your region (${region.country}).`
            : 'Polymarket doesn’t allow trading from your region.',
        )
      }
      setStep('preparing')
      const { sessionAddress } = await api<{ sessionAddress: string }>(
        `/api/connections/${connection.id}/polymarket/session`,
        { method: 'POST' },
      )
      prepared = true
      const owner = await ownerClient()
      const { WalletType, SessionSignerKnownScope } = await import('@polymarket/client')
      if (owner.account.walletType !== WalletType.DEPOSIT_WALLET) {
        throw new PlainError(
          'This Polymarket account is an older kind (made before May 2026). Polymarket only lets apps trade for newer accounts, so it stays read-only here.',
        )
      }
      setStep('authorising')
      await owner.authorizeSessionKey({ address: sessionAddress, scopes: [SessionSignerKnownScope.CLOB] })
      setStep('verifying')
      await activateWithRetry(connection.id)
      await queryClient.invalidateQueries({ queryKey: ['connections'] })
    } catch (err) {
      if (prepared)
        await api(`/api/connections/${connection.id}/polymarket/session/forget`, { method: 'POST' }).catch(
          () => {},
        )
      setError(explain(err))
    } finally {
      setStep('idle')
    }
  }

  async function turnOff() {
    setError(null)
    const sessionAddress =
      typeof connection.meta.sessionAddress === 'string' ? connection.meta.sessionAddress : null
    try {
      if (sessionAddress && walletClient) {
        const owner = await ownerClient()
        setStep('revoking')
        await owner.revokeSessionKey({ address: sessionAddress })
      }
      await api(`/api/connections/${connection.id}/polymarket/session/forget`, { method: 'POST' })
      await queryClient.invalidateQueries({ queryKey: ['connections'] })
    } catch (err) {
      setError(explain(err))
    } finally {
      setStep('idle')
    }
  }

  const walletMismatch = isConnected && signer && address && address.toLowerCase() !== signer

  return (
    <div className="flex flex-col gap-3 border-t border-edge pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-caption">
          {on ? (
            <>
              <span className="text-command">Trading on</span> · sell or buy from the glasses
            </>
          ) : (
            'Read-only. Turn on trading to sell or buy from the glasses.'
          )}
        </p>
        {!isConnected ? (
          <CommandButton size="sm" variant="secondary" onClick={() => void openWallet()}>
            Connect wallet
          </CommandButton>
        ) : on ? (
          <CommandButton size="sm" variant="secondary" disabled={busy} onClick={() => void turnOff()}>
            {busy ? 'Turning off…' : 'Turn off trading'}
          </CommandButton>
        ) : (
          <CommandButton size="sm" disabled={busy || !walletClient} onClick={() => void turnOn()}>
            {busy ? 'Turning on…' : 'Turn on trading'}
          </CommandButton>
        )}
      </div>
      {walletMismatch && (
        <p className="text-[13px] text-warn">
          Your wallet {shortAddress(address)} isn’t the one this account was connected with (
          {shortAddress(signer)}).
        </p>
      )}
      {busy && (
        <p role="status" className="text-[13px] text-body">
          {STEP_LABEL[step]}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-down">
          {error}
        </p>
      )}
    </div>
  )
}

function explain(err: unknown): string {
  return friendlyError(err, 'Polymarket didn’t accept this. Try again.')
}

/** Polymarket may take a moment to show a fresh authorisation; retry briefly. */
async function activateWithRetry(connectionId: string): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await api(`/api/connections/${connectionId}/polymarket/session/activate`, { method: 'POST' })
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 2_000))
    }
  }
  throw lastError
}
