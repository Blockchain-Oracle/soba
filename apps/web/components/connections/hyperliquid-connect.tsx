'use client'

import { ExchangeClient, HttpTransport } from '@nktkas/hyperliquid'
import { type Mode, VENUES } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { useAccount, useWalletClient } from 'wagmi'
import { SafetyReceipt } from '@/components/connections/connect-panel'
import { ConnectedWallet, SwitchWalletButton } from '@/components/connections/connected-wallet'
import { openWallet } from '@/components/providers/wallet-provider'
import { Button, buttonClasses } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Stepper, StepperIndicator, StepperItem, StepperSeparator } from '@/components/ui/stepper'
import { ApiError, api, friendlyError } from '@/lib/api'
import { keys } from '@/lib/query-keys'
import { ROUTES } from '@/lib/routes'
import { shortAddress } from '@/lib/venues'

type Step = 'idle' | 'preparing' | 'signing' | 'verifying' | 'done'

const FAUCET_URL = 'https://app.hyperliquid-testnet.xyz/drip'

/**
 * Hyperliquid in three steps: connect a wallet, approve Sōba's agent once
 * (it can trade, it can never withdraw, it expires in 180 days), and the
 * server checks Hyperliquid itself before calling it connected.
 */
export function HyperliquidConnect({ onDone, presetMode }: { onDone: () => void; presetMode?: Mode }) {
  const venue = VENUES.hyperliquid
  const [mode, setMode] = useState<Mode>(presetMode ?? 'test')
  const [step, setStep] = useState<Step>('idle')
  /** `wallet`: the wallet itself is the problem (no account, no deposit): offer another one. */
  const [error, setError] = useState<{
    message: string
    help?: { label: string; url: string }
    wallet?: boolean
  } | null>(null)
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const queryClient = useQueryClient()

  async function approve() {
    if (!address || !walletClient) return
    setError(null)
    try {
      setStep('preparing')
      const prep = await api<{
        connectionId: string
        agentAddress: `0x${string}`
        agentName: string
        isTestnet: boolean
      }>('/api/connections/hyperliquid/prepare', { method: 'POST', json: { mode, address } })

      setStep('signing')
      const exchange = new ExchangeClient({
        transport: new HttpTransport({ isTestnet: prep.isTestnet }),
        wallet: walletClient,
      })
      await exchange.approveAgent({ agentAddress: prep.agentAddress, agentName: prep.agentName })

      setStep('verifying')
      await activateWithRetry(prep.connectionId)
      // Everything that shows accounts reads again now (the live push refines it as the first read lands).
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['connections'] }),
        queryClient.invalidateQueries({ queryKey: keys.portfolio('me') }),
        queryClient.invalidateQueries({ queryKey: keys.me }),
        queryClient.invalidateQueries({ queryKey: ['history'] }),
      ])
      setStep('done')
    } catch (err) {
      setStep('idle')
      const message = err instanceof Error ? err.message : String(err)
      // The server checked the wallet before any key or signature: show its reason and the one place that fixes it.
      const help =
        err instanceof ApiError ? (err.body?.help as { label: string; url: string } | undefined) : undefined
      if (err instanceof ApiError && help) {
        setError({ message: err.message, help, wallet: true })
      } else if (/deposit/i.test(message)) {
        setError({
          message:
            mode === 'test'
              ? 'This wallet has no Hyperliquid Testnet balance yet. Get practice USDC from the faucet, then try again.'
              : 'This wallet has never deposited on Hyperliquid. Deposit first, then try again.',
          help:
            mode === 'test'
              ? { label: 'Get practice USDC', url: FAUCET_URL }
              : { label: 'Deposit on Hyperliquid', url: 'https://app.hyperliquid.xyz/trade' },
          wallet: true,
        })
      } else if (/reject|denied|cancel/i.test(message)) {
        setError({ message: 'You cancelled the approval in your wallet. Nothing was changed.' })
      } else {
        setError({ message: friendlyError(err, 'Hyperliquid didn’t accept the approval. Try again.') })
      }
    }
  }

  const busy = step === 'preparing' || step === 'signing' || step === 'verifying'

  if (step === 'done' && address) {
    return (
      <SafetyReceipt
        title={`Hyperliquid ${mode === 'test' ? 'Testnet' : 'Mainnet'} connected`}
        accountRef={`Wallet ${shortAddress(address)}`}
        report={[
          { label: 'Trading agent approved by your wallet', status: 'pass' },
          {
            label: 'Cannot withdraw',
            status: 'pass',
            detail: 'It can never send money out of your account',
          },
          { label: 'Expires in 180 days', status: 'info', detail: 'Disconnect any time to end it sooner' },
        ]}
        actions={
          <>
            <Button onClick={onDone}>Done</Button>
            <Link href={ROUTES.app} className={buttonClasses('secondary')}>
              See it on Home
            </Link>
          </>
        }
      />
    )
  }

  const walletReady = isConnected && Boolean(address)

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        {!presetMode && (
          <SegmentedControl
            label="Account type"
            value={mode}
            onChange={(next) => setMode(next as Mode)}
            options={[
              { value: 'test', label: venue.test.label },
              { value: 'live', label: 'Mainnet' },
            ]}
          />
        )}
        <p className="text-md text-muted-ink">
          {mode === 'test'
            ? venue.test.note
            : 'Live uses your real Hyperliquid account. Every order still needs your tap on the glasses.'}
        </p>
      </div>

      <Stepper orientation="vertical" value={walletReady ? 2 : 1}>
        <StepperItem step={1} completed={walletReady} className="relative items-start not-last:flex-1">
          <div className="flex w-full items-start gap-4 pb-8">
            <StepperIndicator className="size-7 shrink-0 bg-control text-xs font-semibold text-ink data-[state=completed]:bg-accent data-[state=completed]:text-on-accent" />
            <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
              <div>
                <p className="text-lg tracking-[-0.02em] text-ink">Connect your wallet</p>
                <p className="mt-1 text-md text-muted-ink">MetaMask or any WalletConnect wallet.</p>
              </div>
              {walletReady && address ? (
                <ConnectedWallet address={address} className="shrink-0 justify-end" />
              ) : (
                <Button variant="secondary" size="sm" onClick={() => void openWallet()}>
                  Connect
                </Button>
              )}
            </div>
          </div>
          <StepperSeparator className="absolute top-8 bottom-0 left-3.5 m-0 w-px -translate-x-1/2 bg-hairline" />
        </StepperItem>
        <StepperItem step={2} loading={busy} className="relative items-start">
          <div className="flex w-full items-start gap-4">
            <StepperIndicator className="size-7 shrink-0 bg-control text-xs font-semibold text-ink" />
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <div>
                <p className="text-lg tracking-[-0.02em] text-ink">Approve Sōba once</p>
                <p className="mt-1 text-md text-muted-ink">
                  One signature. Sōba can trade, never withdraw. Lasts 180 days.
                </p>
              </div>
              <Button className="w-full" disabled={!walletReady || !walletClient || busy} onClick={approve}>
                {step === 'preparing'
                  ? 'Preparing…'
                  : step === 'signing'
                    ? 'Check your wallet…'
                    : step === 'verifying'
                      ? 'Checking with Hyperliquid…'
                      : 'Approve in my wallet'}
              </Button>
            </div>
          </div>
        </StepperItem>
      </Stepper>

      {error && (
        <InlineAlert tone="error" title={error.message}>
          {(error.help || error.wallet) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {error.wallet && (
                <SwitchWalletButton className={buttonClasses('secondary', 'sm')} label="Use another wallet" />
              )}
              {error.help && (
                <a
                  href={error.help.url}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClasses('ghost', 'sm')}
                >
                  {error.help.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>
          )}
        </InlineAlert>
      )}
    </div>
  )
}

/** Hyperliquid may take a moment to show a fresh approval; retry briefly. */
async function activateWithRetry(connectionId: string): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await api(`/api/connections/${connectionId}/hyperliquid/activate`, { method: 'POST' })
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1_500))
    }
  }
  throw lastError
}
