'use client'

import { type Mode, VENUES } from '@soba/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronRight, ExternalLink, Info, Loader2, QrCode } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { renderSVG } from 'uqr'
import { MODE_NAME } from '@/components/app/mode-switch'
import { Button, buttonClasses } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Skeleton } from '@/components/ui/skeleton'
import { WizardSteps } from '@/components/ui/wizard-steps'
import { api, type ConnectionDto, friendlyError } from '@/lib/api'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { shortAddress, VENUE_LOGOS } from '@/lib/venues'

type WalletVenue = 'gram' | 'trust'
/** A TON wallet from the official TON Connect list (served by the API with its logo). */
interface TonWallet {
  app: string
  name: string
  imageUrl: string
}

/**
 * Each TON wallet in one line, and what Practice needs from it
 * Testnet steps only where the
 * wallet documents them; Telegram's own wallet is mainnet only.
 */
const TON_LINE: Record<string, { line: string; practice: 'no' | 'steps' | 'unknown'; steps?: string }> = {
  telegram: { line: 'The Gram wallet built into Telegram', practice: 'no' },
  gramwallet: { line: 'The Gram Wallet app', practice: 'unknown' },
  'telegram-wallet': { line: 'Wallet bot in Telegram', practice: 'unknown' },
  tonkeeper: { line: 'TON wallet app', practice: 'unknown' },
  mytonwallet: {
    line: 'TON wallet app and browser extension',
    practice: 'steps',
    steps: 'Settings → tap the app version 5 times → Developer Options → Testnet',
  },
}
const STEPS = [
  { id: 'wallet', label: 'Wallet' },
  { id: 'approve', label: 'Approve' },
  { id: 'done', label: 'Done' },
] as const
/** How often the page asks whether the wallet has answered. */
const POLL_MS = 2_000

type State =
  | { k: 'pick' }
  | { k: 'starting'; name: string }
  | { k: 'waiting'; name: string; connectionId: string; link: string; openUrl: string }
  | { k: 'done'; name: string; connection: ConnectionDto | null }
  | { k: 'failed'; name: string; error: string }

/**
 * Connect a wallet so the glasses can send from it: pick the wallet (Gram:
 * the official TON list with logos; Trust: WalletConnect), approve in it
 * (scan the QR on a computer, or open it on a phone, never replacing this
 * tab), and from then on every send waits for approval in that wallet.
 */
export function WalletConnect({
  venue,
  mode,
  onDone,
}: {
  venue: WalletVenue
  mode: Mode
  onDone: () => void
}) {
  const [state, setState] = useState<State>({ k: 'pick' })
  const phone = useMediaQuery('(max-width: 640px)')
  const client = useQueryClient()

  async function start(app: string | null, name: string) {
    setState({ k: 'starting', name })
    try {
      if (venue === 'gram') {
        const r = await api<{ connectionId: string; link: string }>('/api/connections/gram/start', {
          method: 'POST',
          json: { mode, app },
        })
        setState({ k: 'waiting', name, connectionId: r.connectionId, link: r.link, openUrl: r.link })
      } else {
        const r = await api<{ connectionId: string; uri: string }>('/api/connections/trust/start', {
          method: 'POST',
          json: { mode },
        })
        setState({
          k: 'waiting',
          name,
          connectionId: r.connectionId,
          link: r.uri,
          openUrl: `https://link.trustwallet.com/wc?uri=${encodeURIComponent(r.uri)}`,
        })
      }
    } catch (err) {
      setState({ k: 'failed', name, error: friendlyError(err, 'Couldn’t start connecting. Try again.') })
    }
  }

  // Wait for the wallet's answer.
  const waiting = state.k === 'waiting' ? state : null
  useEffect(() => {
    if (!waiting) return
    let stopped = false
    const timer = setInterval(async () => {
      const r = await api<{ status: 'waiting' | 'connected' | 'failed'; error?: string }>(
        `/api/connections/${waiting.connectionId}/pairing`,
      ).catch(() => null)
      if (stopped || !r || r.status === 'waiting') return
      clearInterval(timer)
      if (r.status === 'failed') {
        setState({
          k: 'failed',
          name: waiting.name,
          error: r.error ?? `${waiting.name} didn’t connect. Start again.`,
        })
        return
      }
      const list = await api<{ connections: ConnectionDto[] }>('/api/connections').catch(() => null)
      for (const key of ['connections', 'portfolio', 'activity'])
        void client.invalidateQueries({ queryKey: [key] })
      setState({
        k: 'done',
        name: waiting.name,
        connection: list?.connections.find((c) => c.id === waiting.connectionId) ?? null,
      })
    }, POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [waiting, client])

  const index = state.k === 'pick' || state.k === 'starting' ? 0 : state.k === 'done' ? 2 : 1
  return (
    <WizardSteps steps={STEPS} index={index} failed={state.k === 'failed'}>
      {state.k === 'pick' || state.k === 'starting' ? (
        venue === 'gram' ? (
          <TonWallets
            mode={mode}
            starting={state.k === 'starting'}
            onPick={(w) => void start(w.app, w.name)}
          />
        ) : (
          <TrustStart
            mode={mode}
            starting={state.k === 'starting'}
            onStart={() => void start(null, 'Trust Wallet')}
          />
        )
      ) : state.k === 'waiting' ? (
        <Approve state={state} phone={phone} onRestart={() => setState({ k: 'pick' })} />
      ) : state.k === 'failed' ? (
        <div className="flex flex-col gap-3">
          <div role="alert" className="rounded-lg bg-down-soft px-3.5 py-3 text-md text-ink">
            {state.error}
          </div>
          <Button variant="secondary" className="self-start" onClick={() => setState({ k: 'pick' })}>
            Start again
          </Button>
        </div>
      ) : (
        <Connected
          venue={venue}
          mode={mode}
          name={state.name}
          connection={state.connection}
          onDone={onDone}
        />
      )}
    </WizardSteps>
  )
}

/** The official TON wallet list: logo, name, one line; Practice dims the mainnet-only ones. */
function TonWallets({
  mode,
  starting,
  onPick,
}: {
  mode: Mode
  starting: boolean
  onPick: (w: TonWallet) => void
}) {
  const wallets = useQuery({
    queryKey: ['gram-wallets'],
    queryFn: () => api<{ wallets: TonWallet[] }>('/api/connections/gram/wallets').then((r) => r.wallets),
    staleTime: 3_600_000,
  })
  if (wallets.isPending)
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
    )
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-ink">
        Sōba shows this wallet's coins and prepares sends and swaps; your wallet asks you to approve each one.
      </p>
      <TonWalletList wallets={wallets.data ?? []} mode={mode} starting={starting} onPick={onPick} />
    </div>
  )
}

function TonWalletList({
  wallets,
  mode,
  starting,
  onPick,
}: {
  wallets: TonWallet[]
  mode: Mode
  starting: boolean
  onPick: (w: TonWallet) => void
}) {
  return (
    <ul className="-mx-2 flex flex-col">
      {wallets.map((w) => {
        const about = TON_LINE[w.app]
        const off = mode === 'test' && about?.practice === 'no'
        return (
          <li key={w.app}>
            <button
              type="button"
              disabled={off || starting}
              onClick={() => onPick(w)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-raised disabled:pointer-events-none disabled:opacity-45"
            >
              {/* biome-ignore lint/performance/noImgElement: logos from the official TON Connect list, any host */}
              <img src={w.imageUrl} alt="" className="size-10 shrink-0 rounded-md bg-control object-cover" />
              <span className="min-w-0 flex-1">
                <span className="block text-md font-medium text-ink">{w.name}</span>
                <span className="block truncate text-sm text-muted-ink">
                  {off ? 'Mainnet only: no Practice' : (about?.line ?? 'TON wallet')}
                </span>
                {mode === 'test' && about?.steps ? (
                  <span className="mt-0.5 block text-xs text-faint">Testnet: {about.steps}</span>
                ) : null}
              </span>
              {starting ? null : <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function TrustStart({ mode, starting, onStart }: { mode: Mode; starting: boolean; onStart: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset">
        <Image src={VENUE_LOGOS.trust} alt="" width={40} height={40} className="size-10" />
        <div className="min-w-0">
          <p className="text-md font-medium text-ink">Trust Wallet</p>
          <p className="text-sm text-muted-ink">
            {mode === 'test' ? 'Sepolia and other test networks' : 'Ethereum, Base, BNB and more'}
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-ink">
        Sōba shows this wallet's coins and prepares sends and swaps; Trust Wallet asks you to approve each
        one.
      </p>
      <p className="flex items-start gap-2 text-sm text-muted-ink">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Trust may say it can’t verify Sōba. That’s expected: Sōba’s server holds the connection so your
        glasses can reach your wallet.
      </p>
      {mode === 'test' ? (
        <p className="flex items-start gap-2 text-sm text-muted-ink">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Test networks: Trust’s browser extension → Settings → Developer Settings → Enable Testnets.
        </p>
      ) : null}
      <Button disabled={starting} onClick={onStart}>
        {starting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Connect Trust Wallet
      </Button>
    </div>
  )
}

/** Approve in the wallet: a QR on a computer, one Open button on a phone (a new tab, never this one). */
function Approve({
  state,
  phone,
  onRestart,
}: {
  state: Extract<State, { k: 'waiting' }>
  phone: boolean
  onRestart: () => void
}) {
  const [showQr, setShowQr] = useState(!phone)
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      {showQr ? (
        <>
          <div
            role="img"
            aria-label={`QR code to connect ${state.name}`}
            className="w-56 rounded-xl bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: uqr returns a self-contained SVG of the link Sōba made
            dangerouslySetInnerHTML={{ __html: renderSVG(state.link, { border: 0 }) }}
          />
          <p className="text-sm text-muted-ink">Scan with {state.name} or your phone’s camera</p>
        </>
      ) : null}
      <div className="flex w-full flex-wrap justify-center gap-2">
        <a
          href={state.openUrl}
          target="_blank"
          rel="noreferrer"
          className={buttonClasses(phone ? 'primary' : 'secondary', 'md', phone ? 'w-full' : undefined)}
        >
          Open {state.name} <ExternalLink className="size-4" aria-hidden />
        </a>
        <CopyButton label="Copy link" text={state.link} size="md" />
      </div>
      {phone && !showQr ? (
        <button
          type="button"
          onClick={() => setShowQr(true)}
          className="flex items-center gap-1.5 text-sm text-muted-ink"
        >
          <QrCode className="size-4" aria-hidden /> Didn’t open? Show QR
        </button>
      ) : null}
      <p role="status" className="flex items-center gap-2 text-md text-body">
        <Loader2 className="size-4 animate-spin text-muted-ink" aria-hidden />
        Approve in {state.name}…
      </p>
      <button type="button" onClick={onRestart} className="text-sm text-muted-ink hover:text-ink">
        Pick another wallet
      </button>
    </div>
  )
}

function Connected({
  venue,
  mode,
  name,
  connection,
  onDone,
}: {
  venue: WalletVenue
  mode: Mode
  name: string
  connection: ConnectionDto | null
  onDone: () => void
}) {
  const address = connection
    ? typeof connection.meta.address === 'string'
      ? connection.meta.address
      : connection.accountRef
    : null
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-up text-on-up">
          <Check className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-md font-semibold text-ink">{name} connected</p>
          <p className="truncate text-sm text-muted-ink">
            <span className={cn(mode === 'test' && 'text-practice')}>{MODE_NAME[mode]}</span>
            {address ? <span className="num"> · {shortAddress(address)}</span> : null}
          </p>
        </div>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {[`Every send waits for you in ${name}`, 'Sōba can’t move anything by itself'].map((chip) => (
          <li
            key={chip}
            className="flex items-center gap-1.5 rounded-sm bg-up-soft px-2 py-1 text-sm text-ink"
          >
            <Check className="size-3.5 text-up" aria-hidden />
            {chip}
          </li>
        ))}
      </ul>
      <Button className="w-full" onClick={onDone}>
        Open {VENUES[venue].name}
      </Button>
    </div>
  )
}
