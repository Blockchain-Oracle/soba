'use client'

import { ExchangeClient, HttpTransport } from '@nktkas/hyperliquid'
import { type Mode, VENUES } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { useAccount, useWalletClient } from 'wagmi'
import { SafetyReceipt } from '@/components/connections/connect-panel'
import { openWallet } from '@/components/providers/wallet-provider'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Stepper, StepperIndicator, StepperItem, StepperSeparator } from '@/components/ui/stepper'
import { api, friendlyError } from '@/lib/api'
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
  const [error, setError] = useState<{ message: string; faucet?: boolean } | null>(null)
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
      await queryClient.invalidateQueries({ queryKey: ['connections'] })
      setStep('done')
    } catch (err) {
      setStep('idle')
      const message = err instanceof Error ? err.message : String(err)
      if (/deposit/i.test(message)) {
        setError({
          message:
            mode === 'test'
              ? 'This wallet has no Hyperliquid Testnet balance yet. Get practice USDC from the faucet, then try again.'
              : 'This wallet has never deposited on Hyperliquid. Deposit first, then try again.',
          faucet: mode === 'test',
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
        title={`Hyperliquid ${mode === 'test' ? 'Practice' : 'Live'} connected`}
        accountRef={`Wallet ${shortAddress(address)}`}
        report={[
          { label: 'Trading agent approved by your wallet', status: 'pass' },
          {
            label: 'Cannot withdraw',
            status: 'pass',
            detail: 'Hyperliquid never lets an approved app move money',
          },
          { label: 'Expires in 180 days', status: 'info', detail: 'Disconnect any time to end it sooner' },
        ]}
        actions={
          <>
            <CommandButton onClick={onDone}>Done</CommandButton>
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
              { value: 'test', label: `Practice · ${venue.test.label}` },
              { value: 'live', label: 'Live' },
            ]}
          />
        )}
        <p className="text-[14px] text-caption">
          {mode === 'test'
            ? venue.test.note
            : 'Live uses your real Hyperliquid account. Every order still needs your tap on the glasses.'}
        </p>
      </div>

      <Stepper orientation="vertical" value={walletReady ? 2 : 1}>
        <StepperItem step={1} completed={walletReady} className="relative items-start not-last:flex-1">
          <div className="flex w-full items-start gap-4 pb-8">
            <StepperIndicator className="size-7 shrink-0 bg-control text-[12px] font-semibold text-headline data-[state=completed]:bg-command data-[state=completed]:text-on-command" />
            <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
              <div>
                <p className="text-[17px] tracking-[-0.02em] text-headline">Connect your wallet</p>
                <p className="mt-1 text-[14px] text-caption">MetaMask or any WalletConnect wallet.</p>
              </div>
              {walletReady && address ? (
                <button
                  type="button"
                  onClick={() => void openWallet()}
                  className="shrink-0 font-mono text-[13px] text-body underline-offset-4 hover:underline"
                >
                  {shortAddress(address)}
                </button>
              ) : (
                <CommandButton variant="secondary" size="sm" onClick={() => void openWallet()}>
                  Connect
                </CommandButton>
              )}
            </div>
          </div>
          <StepperSeparator className="absolute top-8 bottom-0 left-3.5 m-0 w-px -translate-x-1/2 bg-edge" />
        </StepperItem>
        <StepperItem step={2} loading={busy} className="relative items-start">
          <div className="flex w-full items-start gap-4">
            <StepperIndicator className="size-7 shrink-0 bg-control text-[12px] font-semibold text-headline" />
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <div>
                <p className="text-[17px] tracking-[-0.02em] text-headline">Approve Sōba once</p>
                <p className="mt-1 text-[14px] text-caption">
                  One signature. Sōba can trade, never withdraw. Lasts 180 days.
                </p>
              </div>
              <CommandButton
                className="w-full"
                disabled={!walletReady || !walletClient || busy}
                onClick={approve}
              >
                {step === 'preparing'
                  ? 'Preparing…'
                  : step === 'signing'
                    ? 'Check your wallet…'
                    : step === 'verifying'
                      ? 'Checking with Hyperliquid…'
                      : 'Approve in my wallet'}
              </CommandButton>
            </div>
          </div>
        </StepperItem>
      </Stepper>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-2 border border-down/40 bg-down/5 px-4 py-3 text-[15px]"
        >
          <p className="text-down">{error.message}</p>
          {error.faucet && (
            <a
              href={FAUCET_URL}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses('secondary', 'sm', 'self-start')}
            >
              Get practice USDC<span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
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
