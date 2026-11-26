'use client'

import { type Mode, VENUES } from '@soba/core'
import { formatCents, formatUsd, signedUsd } from '@soba/glass-format'
import { useQueryClient } from '@tanstack/react-query'
import { ClipboardPaste } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { SafetyReceipt } from '@/components/connections/connect-panel'
import { ConnectedWallet } from '@/components/connections/connected-wallet'
import { openWallet } from '@/components/providers/wallet-provider'
import { Button, buttonClasses } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError, api } from '@/lib/api'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'

/** What the server found for an address, before anything is saved. */
export interface PolymarketLookup {
  /** The Polymarket account whose positions are read (often a proxy wallet, not the signer). */
  account: string
  /** How `account` was found from what the user gave. */
  source: 'proxy' | 'direct'
  holdings: number
  valueUsd: number
  pnlUsd: number
  top: { title: string; outcome: string; price: number; valueUsd: number }[]
  trading: { allowed: boolean; reason?: string }
}

const ADDRESS = /^0x[a-fA-F0-9]{40}$/

/**
 * Polymarket: connect a wallet (or paste your Polymarket address), see what
 * Sōba found, then save. Reading needs no approval; trading is a separate,
 * optional step in Live.
 */
export function PolymarketConnect({ onDone, presetMode }: { onDone: () => void; presetMode?: Mode }) {
  const venue = VENUES.polymarket
  const [mode, setMode] = useState<Mode>(presetMode ?? 'live')
  const { address: walletAddress, isConnected } = useAccount()
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<PolymarketLookup | null>(null)
  const [busy, setBusy] = useState<'lookup' | 'save' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const queryClient = useQueryClient()

  const address = (ADDRESS.test(typed.trim()) ? typed.trim() : walletAddress) ?? null

  // A connected wallet is looked up straight away: no extra button for the common case.
  // biome-ignore lint/correctness/useExhaustiveDependencies: look up once per wallet address
  useEffect(() => {
    if (walletAddress && !typed) void lookup(walletAddress)
  }, [walletAddress])

  async function lookup(target: string) {
    setError(null)
    setFound(null)
    setBusy('lookup')
    try {
      setFound(
        await api<PolymarketLookup>('/api/connections/polymarket/lookup', {
          method: 'POST',
          json: { mode, address: target },
        }),
      )
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t reach Polymarket. Try again in a moment.')
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    if (!found || !address) return
    setBusy('save')
    setError(null)
    try {
      await api('/api/connections/polymarket', {
        method: 'POST',
        json: { mode, address, account: found.account },
      })
      await queryClient.invalidateQueries({ queryKey: ['connections'] })
      setSaved(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t save the connection. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function paste() {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      setTyped(text)
      if (ADDRESS.test(text)) void lookup(text)
      else setError('That isn’t a wallet address. It starts with 0x and has 40 more characters.')
    } catch {
      setError('Your browser blocked reading the clipboard. Paste into the box instead.')
    }
  }

  if (saved && found) {
    return (
      <SafetyReceipt
        title={`Polymarket ${mode === 'test' ? 'Testnet' : 'Mainnet'} connected`}
        accountRef={`Account ${shortAddress(found.account)}`}
        report={[
          {
            label: `${found.holdings} open bet${found.holdings === 1 ? '' : 's'} found`,
            status: 'pass',
            detail: found.holdings ? `${formatUsd(found.valueUsd)} at today’s odds` : undefined,
          },
          { label: 'Reads bets and live odds', status: 'pass' },
          { label: 'Can’t move your money', status: 'pass', detail: 'No key or approval was given' },
          mode === 'live'
            ? {
                label: found.trading.allowed
                  ? 'Trading is off until you turn it on'
                  : 'Trading isn’t available here',
                status: found.trading.allowed ? 'info' : 'warn',
                detail: found.trading.allowed
                  ? 'It needs one approval from your wallet'
                  : found.trading.reason,
              }
            : { label: 'Read-only', status: 'info', detail: venue.test.note },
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

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        {!presetMode && (
          <SegmentedControl
            label="Account type"
            value={mode}
            onChange={(next) => setMode(next as Mode)}
            options={[
              { value: 'live', label: 'Mainnet' },
              { value: 'test', label: `Testnet · ${venue.test.label}` },
            ]}
          />
        )}
        <p className="text-md text-muted-ink">
          {mode === 'test'
            ? venue.test.note
            : 'Your real Polymarket account. Read-only now; turn on trading later.'}
        </p>
      </div>

      <section className="flex flex-col gap-4">
        <div>
          <p className="text-lg tracking-[-0.02em] text-ink">Your Polymarket account</p>
          <p className="mt-1 text-md text-muted-ink">
            Connect the wallet you use on Polymarket. Signed up with email? Paste the address from your
            Polymarket profile instead.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isConnected && walletAddress ? (
            <ConnectedWallet address={walletAddress} />
          ) : (
            <Button variant="secondary" size="sm" onClick={() => void openWallet()}>
              Connect wallet
            </Button>
          )}
          <span className="text-sm text-muted-ink">or</span>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (ADDRESS.test(typed.trim())) void lookup(typed.trim())
            else setError('That isn’t a wallet address. It starts with 0x and has 40 more characters.')
          }}
        >
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="0x… your Polymarket address"
            spellCheck={false}
            autoComplete="off"
            aria-label="Polymarket address"
            className="font-mono text-md"
          />
          <Button type="button" variant="secondary" size="sm" onClick={() => void paste()}>
            <ClipboardPaste aria-hidden className="size-4" /> Paste
          </Button>
        </form>
      </section>

      {busy === 'lookup' && (
        <div role="status" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-40 rounded-sm" />
          <Skeleton className="h-16 rounded-sm" />
        </div>
      )}

      {found && (
        <section aria-label="What Sōba found" className="flex flex-col gap-4">
          <div className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline">
            <div className="flex items-baseline justify-between gap-4 px-4 py-3">
              <p className="text-sm font-medium text-muted-ink">Account</p>
              <p className="font-mono text-sm text-ink">
                {shortAddress(found.account)}
                {found.source === 'proxy' && (
                  <span className="ml-2 text-muted-ink">your Polymarket wallet</span>
                )}
              </p>
            </div>
            <div className="grid grid-cols-3">
              {[
                ['Bets', String(found.holdings)],
                ['Value', formatUsd(found.valueUsd)],
                ['Open PnL', signedUsd(found.pnlUsd)],
              ].map(([label, value], i) => (
                <div
                  key={label}
                  className={cn('flex flex-col gap-1 px-4 py-3', i < 2 && 'border-r border-hairline')}
                >
                  <p className="text-sm font-medium text-muted-ink">{label}</p>
                  <p className="text-xl leading-none text-ink tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            {found.top.map((t) => (
              <div
                key={`${t.title}-${t.outcome}`}
                className="flex items-baseline justify-between gap-4 px-4 py-3"
              >
                <p className="min-w-0 truncate text-md text-body">{t.title}</p>
                <p className="shrink-0 font-mono text-sm text-ink">
                  {t.outcome} {formatCents(t.price)}
                </p>
              </div>
            ))}
          </div>
          {found.holdings === 0 && (
            <p className="text-md text-muted-ink">
              No open bets on this address. If you trade with a different wallet, use that one.
            </p>
          )}
          <Button className="w-full" disabled={busy !== null || !address} onClick={() => void save()}>
            {busy === 'save' ? 'Saving…' : 'Connect Polymarket'}
          </Button>
        </section>
      )}

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
    </div>
  )
}
