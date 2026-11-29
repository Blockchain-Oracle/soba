'use client'

import { type Mode, VENUES } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, ClipboardPaste, ExternalLink, Info, Loader2, Mail, Wallet } from 'lucide-react'
import Image from 'next/image'
import { type ReactNode, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { PolymarketTrading } from '@/components/connections/polymarket-trading'
import { openWallet } from '@/components/providers/wallet-provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { WizardSteps } from '@/components/ui/wizard-steps'
import { ApiError, api, type ConnectionDto } from '@/lib/api'
import { money } from '@/lib/format'
import { useConnections } from '@/lib/queries'
import { shortAddress, VENUE_LOGOS } from '@/lib/venues'

/** What Polymarket says about an account, before anything is saved. */
export interface PolymarketLookup {
  account: string
  name: string | null
  image: string | null
  createdAt: string | null
  /** Made since 4 May 2026: the only accounts Polymarket lets apps trade for. */
  sessionKeys: boolean
  holdings: number
  valueUsd: number
  trading: { allowed: boolean; reason?: string }
}

type Path = 'wallet' | 'email'
const STEPS = [
  { id: 'how', label: 'Sign-in' },
  { id: 'account', label: 'Your account' },
  { id: 'trade', label: 'Trading' },
  { id: 'done', label: 'Done' },
] as const
/** Polymarket's own help page for moving an email login's key into a wallet app. */
const EXPORT_HELP = 'https://help.polymarket.com/en/articles/13364258-how-do-i-export-my-key'

/**
 * Polymarket: how do you sign in to
 * polymarket.com? With a wallet, Sōba finds the account that wallet controls
 * and shows it ("Is this you?") before anything is signed; trading is a
 * second, optional step for accounts made since 4 May 2026. With email or
 * Google, Sōba reads the account from its profile link, read-only, and says
 * plainly why it can't trade for it.
 */
export function PolymarketConnect({ onDone, mode }: { onDone: () => void; mode: Mode }) {
  const [path, setPath] = useState<Path | null>(null)
  const [step, setStep] = useState(0)
  const [found, setFound] = useState<PolymarketLookup | null>(null)
  const [connectionId, setConnectionId] = useState<string | null>(null)
  const [error, setError] = useState<{ text: string; fix?: string } | null>(null)
  const [busy, setBusy] = useState<'lookup' | 'save' | null>(null)
  const { address, isConnected } = useAccount()
  const queryClient = useQueryClient()
  const connection = useConnections().data?.find((c) => c.id === connectionId) ?? null

  const lookup = async (input: string, wallet: boolean) => {
    setError(null)
    setFound(null)
    setBusy('lookup')
    try {
      setFound(
        await api<PolymarketLookup>('/api/connections/polymarket/lookup', {
          method: 'POST',
          json: { input, mode, wallet },
        }),
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { text: err.message, fix: err.fix }
          : { text: 'Couldn’t reach Polymarket. Try again in a moment.' },
      )
    } finally {
      setBusy(null)
    }
  }

  // The wallet path: the connected wallet is looked up as soon as it's there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per wallet on the wallet path
  useEffect(() => {
    if (path === 'wallet' && address) void lookup(address, true)
  }, [path, address])

  const save = async () => {
    if (!found) return
    setError(null)
    setBusy('save')
    try {
      const saved = await api<{ connectionId: string }>('/api/connections/polymarket', {
        method: 'POST',
        // Only a connected wallet is ever kept as the owner; the server checks it controls the account.
        json: { mode, account: found.account, owner: path === 'wallet' ? address : undefined },
      })
      setConnectionId(saved.connectionId)
      await Promise.all(
        ['connections', 'portfolio', 'activity'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      )
      setStep(2)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { text: err.message, fix: err.fix }
          : { text: 'Couldn’t save that. Try again.' },
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <WizardSteps steps={STEPS} index={step}>
      {step === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-md font-medium text-ink">How do you sign in to polymarket.com?</p>
          <Choice
            icon={<Wallet className="size-5 text-ink" aria-hidden />}
            title="With a wallet app"
            line="MetaMask, Rabby, Coinbase Wallet, Trust…"
            onClick={() => {
              setPath('wallet')
              setStep(1)
            }}
          />
          <Choice
            icon={<Mail className="size-5 text-ink" aria-hidden />}
            title="With email or Google"
            line="Read-only: your bets show, Sōba can’t trade"
            onClick={() => {
              setPath('email')
              setStep(1)
            }}
          />
        </div>
      ) : step === 1 ? (
        <div className="flex flex-col gap-4">
          {path === 'wallet' ? (
            !isConnected ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted-ink">
                  Connect the wallet you sign in to polymarket.com with, to find your Polymarket account.
                  Nothing is signed, and it isn't added as a way to sign in to Sōba.
                </p>
                <Button onClick={() => void openWallet('Connect')}>
                  <Wallet className="size-4" aria-hidden /> Connect your wallet
                </Button>
              </div>
            ) : null
          ) : (
            <PasteProfile busy={busy === 'lookup'} onLookup={(input) => void lookup(input, false)} />
          )}
          {busy === 'lookup' ? (
            <p className="flex items-center gap-2 text-sm text-muted-ink">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Finding your Polymarket account…
            </p>
          ) : null}
          {error ? (
            <div role="alert" className="flex flex-col gap-1 rounded-lg bg-down-soft px-3.5 py-3">
              <p className="text-md font-medium text-ink">{error.text}</p>
              {error.fix ? <p className="text-sm text-body">{error.fix}</p> : null}
              {path === 'wallet' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2 self-start"
                  onClick={() => void openWallet('Account')}
                >
                  Use another wallet
                </Button>
              ) : null}
            </div>
          ) : null}
          {found ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-ink">Is this you?</p>
              <ProfileCard found={found} />
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  onClick={() => (path === 'wallet' ? void openWallet('Account') : setFound(null))}
                >
                  {path === 'wallet' ? 'Another wallet' : 'Not me'}
                </Button>
                <Button className="flex-1" disabled={busy === 'save'} onClick={() => void save()}>
                  {busy === 'save' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  That’s me
                </Button>
              </div>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setStep(0)}
            className="self-start text-sm text-muted-ink hover:text-ink"
          >
            ← How I sign in
          </button>
        </div>
      ) : step === 2 ? (
        <TradingStep path={path ?? 'email'} found={found} connection={connection} onNext={() => setStep(3)} />
      ) : (
        <div className="flex flex-col gap-4">
          {found ? <ProfileCard found={found} /> : null}
          <p className="text-sm text-muted-ink">
            {connection?.meta.sessionStatus === 'active'
              ? 'Can trade from your glasses · can’t withdraw.'
              : 'Read-only: your bets and their odds show on your glasses.'}
          </p>
          <Button className="w-full" onClick={onDone}>
            Open {VENUES.polymarket.name}
          </Button>
        </div>
      )}
    </WizardSteps>
  )
}

function Choice({
  icon,
  title,
  line,
  onClick,
}: {
  icon: ReactNode
  title: string
  line: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3.5 text-left ring-1 ring-hairline ring-inset transition-colors hover:bg-control"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-control">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-md font-medium text-ink">{title}</span>
        <span className="block truncate text-sm text-muted-ink">{line}</span>
      </span>
      <ArrowRight className="size-4 text-faint" aria-hidden />
    </button>
  )
}

/** The account as Polymarket shows it: picture, name, address, and what it holds now. */
function ProfileCard({ found }: { found: PolymarketLookup }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset">
      {found.image ? (
        // biome-ignore lint/performance/noImgElement: Polymarket's own profile picture, any host
        <img src={found.image} alt="" className="size-11 shrink-0 rounded-full bg-control object-cover" />
      ) : (
        <Image src={VENUE_LOGOS.polymarket} alt="" width={44} height={44} className="size-11 rounded-full" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-md font-semibold text-ink">{found.name ?? shortAddress(found.account)}</p>
        <p className="num truncate text-sm text-muted-ink">
          {shortAddress(found.account)} · {found.holdings} open {found.holdings === 1 ? 'bet' : 'bets'}
          {found.holdings ? ` · ${money(found.valueUsd)}` : ''}
        </p>
      </div>
    </div>
  )
}

function PasteProfile({ busy, onLookup }: { busy: boolean; onLookup: (input: string) => void }) {
  const [text, setText] = useState('')
  const paste = async () => {
    const clip = (await navigator.clipboard.readText().catch(() => '')).trim()
    if (clip) {
      setText(clip)
      onLookup(clip)
    }
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onLookup(text.trim())
      }}
    >
      <label htmlFor="pm-profile" className="text-sm text-muted-ink">
        Your profile link, address or @name
      </label>
      <div className="flex gap-2">
        <Input
          id="pm-profile"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="polymarket.com/@name"
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="button" variant="secondary" onClick={() => void paste()}>
          <ClipboardPaste className="size-4" aria-hidden /> Paste
        </Button>
      </div>
      <Button type="submit" disabled={!text.trim() || busy}>
        Find my account
      </Button>
    </form>
  )
}

/**
 * Trading from the glasses: only a wallet login, and only an account made
 * since 4 May 2026, can let Sōba trade (Polymarket's Session Keys). Everyone
 * else stays read-only, and is told why in one line.
 */
function TradingStep({
  path,
  found,
  connection,
  onNext,
}: {
  path: Path
  found: PolymarketLookup | null
  connection: ConnectionDto | null
  onNext: () => void
}) {
  const reason =
    path === 'email'
      ? 'You sign in with email, so its key stays inside Polymarket. Sōba can show your bets, but can’t trade for this account.'
      : found && !found.sessionKeys
        ? 'Polymarket only lets other apps trade for accounts made after 4 May 2026. Yours is older, so it stays read-only here.'
        : found && !found.trading.allowed
          ? (found.trading.reason ??
            'Polymarket doesn’t take orders from where Sōba runs. Your bets still show.')
          : null
  return (
    <div className="flex flex-col gap-4">
      <p className="text-md font-medium text-ink">Let Sōba trade from your glasses?</p>
      {reason ? (
        <>
          <p className="flex items-start gap-2 rounded-lg bg-raised px-3.5 py-3 text-sm text-body">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-ink" aria-hidden />
            {reason}
          </p>
          {path === 'email' ? (
            <a
              href={EXPORT_HELP}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 self-start text-sm text-muted-ink hover:text-ink"
            >
              How Polymarket moves a key to a wallet app <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : null}
          <Button className="w-full" onClick={onNext}>
            Keep it read-only
          </Button>
        </>
      ) : connection ? (
        <PolymarketTrading connection={connection} onDone={onNext} />
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-ink">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
        </p>
      )}
    </div>
  )
}
