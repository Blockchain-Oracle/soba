'use client'

import { useQueryClient } from '@tanstack/react-query'
import { Check, Info, Loader2, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useAccount, useSwitchChain, useWalletClient } from 'wagmi'
import { openWallet } from '@/components/providers/wallet-provider'
import { Button } from '@/components/ui/button'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { api, type ConnectionDto, friendlyError, PlainError } from '@/lib/api'
import { polymarketOwnerClient } from '@/lib/polymarket-owner'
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
/** Polymarket Session Keys always last 180 days. */
const SESSION_DAYS = 180
/** Accounts made since 4 May 2026 are Deposit Wallets, the only kind Session Keys work with. */
const SESSION_KEYS_FROM = Date.parse('2026-05-04T00:00:00Z')
const day = (ms: number) =>
  new Date(ms).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })

/** Polymarket's own answer for the visitor's IP: trading isn't allowed everywhere. */
async function visitorRegion(): Promise<{ blocked: boolean; country?: string }> {
  const response = await fetch('https://polymarket.com/api/geoblock')
  return (await response.json()) as { blocked: boolean; country?: string }
}

/**
 * Trading from the glasses for one Polymarket login (`10-connect-wallets-and-polymarket.md`
 * §1b). On: the account's owner wallet (checked before anything is signed)
 * signs in to the order book and authorises Sōba's trade-only Session Key,
 * scope shown in words. Off: the wallet revokes it, Sōba deletes its copy.
 */
export function PolymarketTrading({
  connection,
  onDone,
}: {
  connection: ConnectionDto
  onDone?: () => void
}) {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const { switchChainAsync } = useSwitchChain()
  const queryClient = useQueryClient()
  const openConnect = useConnectDialog()
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<string | null>(null)

  const on = connection.meta.sessionStatus === 'active'
  const account = connection.accountRef
  const owner = typeof connection.meta.owner === 'string' ? connection.meta.owner.toLowerCase() : null
  const made = Date.parse(String(connection.meta.accountCreatedAt ?? ''))
  const older = Number.isFinite(made) && made < SESSION_KEYS_FROM
  const busy = step !== 'idle'
  // Checked before any signature: only the wallet that controls the account can authorise Sōba.
  const wrongWallet = Boolean(isConnected && owner && address && address.toLowerCase() !== owner)

  async function turnOn() {
    setError(null)
    let prepared = false
    try {
      if (wrongWallet || !owner) return
      setStep('region')
      const region = await visitorRegion()
      if (region.blocked)
        throw new PlainError(
          `Polymarket doesn’t take orders from ${region.country ?? 'your region'}. Your bets still show here.`,
        )
      setStep('preparing')
      const { sessionAddress } = await api<{ sessionAddress: string }>(
        `/api/connections/${connection.id}/polymarket/session`,
        { method: 'POST' },
      )
      prepared = true
      setStep('signing-in')
      const client = await polymarketOwnerClient(walletClient, switchChainAsync, account)
      const { SignerType, WalletType, SessionSignerKnownScope } = await import('@polymarket/client')
      if (client.account.signerType !== SignerType.OWNER)
        throw new PlainError(
          `This wallet (${shortAddress(address ?? '')}) doesn’t control the Polymarket account ${shortAddress(account)}.`,
        )
      if (client.account.walletType !== WalletType.DEPOSIT_WALLET)
        throw new PlainError(
          'Polymarket only lets other apps trade for accounts made after 4 May 2026. Yours is older, so it stays read-only here.',
        )
      setStep('authorising')
      await client.authorizeSessionKey({ address: sessionAddress, scopes: [SessionSignerKnownScope.CLOB] })
      setStep('verifying')
      await activateWithRetry(connection.id)
      await queryClient.invalidateQueries({ queryKey: ['connections'] })
      onDone?.()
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
        const client = await polymarketOwnerClient(walletClient, switchChainAsync, account)
        setStep('revoking')
        await client.revokeSessionKey({ address: sessionAddress })
      }
      await api(`/api/connections/${connection.id}/polymarket/session/forget`, { method: 'POST' })
      await queryClient.invalidateQueries({ queryKey: ['connections'] })
    } catch (err) {
      setError(explain(err))
    } finally {
      setStep('idle')
    }
  }

  if (older)
    return (
      <Note>
        Polymarket only lets other apps trade for accounts made after 4 May 2026. Yours is older, so it stays
        read-only here.
      </Note>
    )

  return (
    <div className="flex flex-col gap-3">
      {on ? (
        <p className="flex items-center gap-2 text-sm text-ink">
          <Check className="size-4 text-up" aria-hidden />
          Trading on · can’t withdraw · turn off any time
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {[
            'Trades only',
            'Can’t withdraw',
            `Ends ${day(Date.now() + SESSION_DAYS * 86_400_000)}`,
            'Turn off any time',
          ].map((chip) => (
            <li key={chip} className="rounded-sm bg-raised px-2 py-1 text-sm text-body">
              {chip}
            </li>
          ))}
        </ul>
      )}

      {!owner ? (
        // Saved from a pasted address: the owner was never checked, so trading starts from the wallet.
        <>
          <Note>To trade, reconnect Polymarket with the wallet you sign in to polymarket.com with.</Note>
          <Button onClick={() => openConnect('polymarket')}>
            <Wallet className="size-4" aria-hidden /> Reconnect with my wallet
          </Button>
        </>
      ) : !isConnected ? (
        <Button onClick={() => void openWallet('Connect')}>
          <Wallet className="size-4" aria-hidden /> Connect {shortAddress(owner)}
        </Button>
      ) : wrongWallet ? (
        <div role="alert" className="flex flex-col gap-2 rounded-lg bg-down-soft px-3.5 py-3">
          <p className="text-sm text-ink">
            This wallet ({shortAddress(address ?? '')}) doesn’t control this Polymarket account. Connect{' '}
            {shortAddress(owner)}, the wallet you sign in with.
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="self-start"
            onClick={() => void openWallet('Account')}
          >
            Use another wallet
          </Button>
        </div>
      ) : on ? (
        <Button variant="secondary" disabled={busy} onClick={() => void turnOff()}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Turn off trading
        </Button>
      ) : (
        <div className="flex gap-2">
          {onDone ? (
            <Button variant="ghost" disabled={busy} onClick={onDone}>
              Not now
            </Button>
          ) : null}
          <Button className="flex-1" disabled={busy || !walletClient} onClick={() => void turnOn()}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Turn on trading
          </Button>
        </div>
      )}
      {busy ? (
        <p role="status" className="text-sm text-body">
          {STEP_LABEL[step]}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-down">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-raised px-3.5 py-3 text-sm text-body">
      <Info className="mt-0.5 size-4 shrink-0 text-muted-ink" aria-hidden />
      {children}
    </p>
  )
}

function explain(err: unknown): string {
  const text = friendlyError(err, 'Polymarket didn’t accept this. Try again.')
  return /user rejected|denied|cancel/i.test(text) ? 'You cancelled in your wallet. Nothing changed.' : text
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
