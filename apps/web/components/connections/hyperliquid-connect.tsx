'use client'

import { ExchangeClient, HttpTransport } from '@nktkas/hyperliquid'
import { type Mode, VENUES } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, ChevronDown, ExternalLink, Info, KeyRound, Loader2, Wallet } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useState } from 'react'
import { useAccount, useWalletClient } from 'wagmi'
import { ConnectedWallet } from '@/components/connections/connected-wallet'
import { openWallet } from '@/components/providers/wallet-provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { WizardSteps } from '@/components/ui/wizard-steps'
import { ApiError, api, friendlyError } from '@/lib/api'
import { cn } from '@/lib/utils'

type Path = 'wallet' | 'email'
type Help = { label: string; url: string }
type Problem = { text: string; fix?: string; help?: Help }

const STEPS = [
  { id: 'how', label: 'Sign-in' },
  { id: 'read', label: 'Account' },
  { id: 'trade', label: 'Trading' },
  { id: 'done', label: 'Done' },
] as const
/** Hyperliquid's own page for making API wallets (named, days valid, authorise). */
const API_PAGE: Record<Mode, string> = {
  live: 'https://app.hyperliquid.xyz/API',
  test: 'https://app.hyperliquid-testnet.xyz/API',
}
/** Hyperliquid allows 3 named API wallets per account. */
const SLOTS_FULL = /max(imum)?.*agent|agent.*limit|too many|already.*3/i
const AGENT_DAYS = 180
const day = (ms: number) =>
  new Date(ms).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * Hyperliquid: connect a wallet and the
 * account shows, read-only, with nothing signed; then one approval lets Sōba
 * trade (an API wallet that can't withdraw, for 180 days). Email sign-ups,
 * whose wallet lives inside Hyperliquid, paste an API wallet they made on
 * Hyperliquid's own API page instead. Sōba never asks for a main key.
 */
export function HyperliquidConnect({ onDone, mode }: { onDone: () => void; mode: Mode }) {
  const [path, setPath] = useState<Path | null>(null)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [canTrade, setCanTrade] = useState(false)
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const queryClient = useQueryClient()

  const refresh = () =>
    Promise.all(
      ['connections', 'portfolio', 'activity', 'me', 'history'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    )
  const fail = (err: unknown, fallback: string) => {
    const help = err instanceof ApiError ? (err.body?.help as Help | undefined) : undefined
    const text = err instanceof Error ? err.message : String(err)
    setProblem(
      /reject|denied|cancel/i.test(text)
        ? { text: 'You cancelled in your wallet. Nothing changed.' }
        : SLOTS_FULL.test(text)
          ? {
              text: 'Hyperliquid allows 3 named app connections and yours are full.',
              fix: 'Remove one on Hyperliquid’s API page, then try again.',
              help: { label: 'Open Hyperliquid’s API page', url: API_PAGE[mode] },
            }
          : {
              text: friendlyError(err, fallback),
              fix: err instanceof ApiError ? err.fix : undefined,
              help,
            },
    )
  }

  async function watch() {
    if (!address) return
    setProblem(null)
    setBusy('watch')
    try {
      await api('/api/connections/hyperliquid/watch', { method: 'POST', json: { mode, address } })
      await refresh()
      setStep(2)
    } catch (err) {
      fail(err, 'Hyperliquid didn’t answer. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function approve() {
    if (!address || !walletClient) return
    setProblem(null)
    try {
      setBusy('Getting Sōba’s trading key ready…')
      const prep = await api<{
        connectionId: string
        agentAddress: `0x${string}`
        agentName: string
        isTestnet: boolean
      }>('/api/connections/hyperliquid/prepare', { method: 'POST', json: { mode, address } })
      setBusy('Approve Sōba in your wallet…')
      const exchange = new ExchangeClient({
        transport: new HttpTransport({ isTestnet: prep.isTestnet }),
        wallet: walletClient,
      })
      await exchange.approveAgent({ agentAddress: prep.agentAddress, agentName: prep.agentName })
      setBusy('Checking with Hyperliquid…')
      await activateWithRetry(prep.connectionId)
      await refresh()
      setCanTrade(true)
      setStep(3)
    } catch (err) {
      fail(err, 'Hyperliquid didn’t accept the approval. Try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <WizardSteps steps={STEPS} index={step} failed={Boolean(problem)}>
      {step === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-md font-medium text-ink">How do you sign in to Hyperliquid?</p>
          <Choice
            icon={<Wallet className="size-5 text-ink" aria-hidden />}
            title="With a wallet app"
            line="MetaMask, Rabby, Coinbase Wallet…"
            onClick={() => {
              setPath('wallet')
              setStep(1)
            }}
          />
          <Choice
            icon={<KeyRound className="size-5 text-ink" aria-hidden />}
            title="With email"
            line="Make an API wallet on Hyperliquid and paste it"
            onClick={() => {
              setPath('email')
              setStep(1)
            }}
          />
        </div>
      ) : step === 1 && path === 'wallet' ? (
        <div className="flex flex-col gap-4">
          {isConnected && address ? (
            <>
              <ConnectedWallet address={address} />
              <p className="text-sm text-muted-ink">Your account shows read-only. Nothing is signed.</p>
              <Button disabled={busy === 'watch'} onClick={() => void watch()}>
                {busy === 'watch' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Show my account
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-ink">
                Connect the wallet you trade with on Hyperliquid. It approves Sōba's trading agent once (the
                agent can trade, never withdraw); it isn't added as a way to sign in.
              </p>
              <Button onClick={() => void openWallet('Connect')}>
                <Wallet className="size-4" aria-hidden /> Connect your wallet
              </Button>
            </>
          )}
          {mode === 'test' ? <Note>{VENUES.hyperliquid.test.note}</Note> : null}
          <ProblemBox problem={problem} />
          <BackLink onClick={() => setStep(0)} />
        </div>
      ) : step === 1 ? (
        <ApiWallet
          mode={mode}
          problem={problem}
          setProblem={setProblem}
          onConnected={async () => {
            await refresh()
            setCanTrade(true)
            setStep(3)
          }}
          onBack={() => setStep(0)}
        />
      ) : step === 2 ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm text-ink">
            <Check className="size-4 text-up" aria-hidden /> Connected, read-only
          </p>
          <p className="text-md font-medium text-ink">Let Sōba trade from your glasses?</p>
          <ul className="flex flex-wrap gap-1.5">
            {[
              'Trades only',
              'Can’t withdraw',
              `Ends ${day(Date.now() + AGENT_DAYS * 86_400_000)}`,
              'Remove any time',
            ].map((chip) => (
              <li key={chip} className="rounded-sm bg-raised px-2 py-1 text-sm text-body">
                {chip}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-ink">One approval in your wallet. It costs nothing.</p>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setStep(3)}>
              Not now
            </Button>
            <Button
              className="flex-1"
              disabled={Boolean(busy) || !walletClient}
              onClick={() => void approve()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Approve trading
            </Button>
          </div>
          {busy ? (
            <p role="status" className="text-sm text-body">
              {busy}
            </p>
          ) : null}
          <ProblemBox problem={problem} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-up text-on-up">
              <Check className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-md font-semibold text-ink">Hyperliquid connected</p>
              <p className="text-sm text-muted-ink">
                {canTrade ? 'Can trade · can’t withdraw' : 'Read-only · approve trading any time on its page'}
              </p>
            </div>
          </div>
          <Button className="w-full" onClick={onDone}>
            Open Hyperliquid
          </Button>
        </div>
      )}
    </WizardSteps>
  )
}

/** Email sign-ups: make an API wallet on Hyperliquid's API page, paste its key and the main address. */
function ApiWallet({
  mode,
  problem,
  setProblem,
  onConnected,
  onBack,
}: {
  mode: Mode
  problem: Problem | null
  setProblem: (p: Problem | null) => void
  onConnected: () => Promise<void>
  onBack: () => void
}) {
  const [address, setAddress] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = /^0x[a-fA-F0-9]{40}$/.test(address.trim()) && key.trim().length >= 64
  const send = async () => {
    setProblem(null)
    setBusy(true)
    try {
      await api('/api/connections/hyperliquid/api-wallet', {
        method: 'POST',
        json: { mode, address: address.trim(), agentKey: key.trim() },
      })
      await onConnected()
    } catch (err) {
      setProblem({
        text: friendlyError(err, 'Hyperliquid didn’t accept that. Try again.'),
        fix: err instanceof ApiError ? err.fix : undefined,
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !busy) void send()
      }}
    >
      <Collapsible.Root className="flex flex-col gap-2">
        <a
          href={API_PAGE[mode]}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset transition-colors hover:bg-control"
        >
          <KeyRound className="size-5 text-ink" aria-hidden />
          <span className="min-w-0 flex-1 text-md font-medium text-ink">
            Make an API wallet on Hyperliquid
          </span>
          <ExternalLink className="size-4 text-muted-ink" aria-hidden />
        </a>
        <Collapsible.Trigger className="group flex items-center gap-1 self-start text-sm text-muted-ink hover:text-ink">
          Where to click
          <ChevronDown
            className="size-3.5 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden
          />
        </Collapsible.Trigger>
        <Collapsible.Content className="text-sm text-body">
          Name it “Sōba”, set days valid to 180, press Generate, then Authorize API Wallet. Copy the private
          key: it’s shown once.
        </Collapsible.Content>
      </Collapsible.Root>
      {mode === 'test' ? (
        <Note>Signed up with email? Hyperliquid gives you a different address on testnet: use that one.</Note>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="hl-address" className="text-sm text-muted-ink">
          Your Hyperliquid address (top right on Hyperliquid)
        </label>
        <Input
          id="hl-address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="0x…"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="hl-agent-key" className="text-sm text-muted-ink">
          The API wallet’s private key
        </label>
        <Input
          id="hl-agent-key"
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <Note>It can trade, never withdraw. Never paste your main wallet’s key.</Note>
      <Button type="submit" disabled={!ready || busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Check and connect
      </Button>
      <ProblemBox problem={problem} />
      <BackLink onClick={onBack} />
    </form>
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

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-ink">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  )
}

function ProblemBox({ problem }: { problem: Problem | null }) {
  if (!problem) return null
  return (
    <div role="alert" className={cn('flex flex-col gap-1 rounded-lg bg-down-soft px-3.5 py-3')}>
      <p className="text-md font-medium text-ink">{problem.text}</p>
      {problem.fix ? <p className="text-sm text-body">{problem.fix}</p> : null}
      {problem.help ? (
        <a
          href={problem.help.url}
          target="_blank"
          rel="noreferrer"
          className="mt-1 flex items-center gap-1.5 self-start text-sm font-medium text-ink underline underline-offset-4"
        >
          {problem.help.label} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      ) : null}
    </div>
  )
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="self-start text-sm text-muted-ink hover:text-ink">
      ← How I sign in
    </button>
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
