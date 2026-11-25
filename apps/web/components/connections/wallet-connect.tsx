'use client'

import { type Mode, VENUES } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, Smartphone } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { renderSVG } from 'uqr'
import { SafetyReceipt } from '@/components/connections/connect-panel'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
import { CopyButton } from '@/components/ui/copy-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { api, type ConnectionDto, friendlyError } from '@/lib/api'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { shortAddress } from '@/lib/venues'

type WalletVenue = 'gram' | 'trust'

/** TON wallets Sōba can connect, Gram first (names as each wallet calls itself). */
const TON_APPS = [
  { value: 'gramwallet', label: 'Gram Wallet' },
  { value: 'tonkeeper', label: 'Keeper' },
  { value: 'telegram-wallet', label: 'Walt' },
  { value: 'mytonwallet', label: 'My Wallet' },
] as const
type TonApp = (typeof TON_APPS)[number]['value']

/** How often the page asks whether the wallet has answered. */
const POLL_MS = 2_000

type State =
  | { k: 'idle' }
  | { k: 'starting' }
  | { k: 'waiting'; connectionId: string; link: string; openUrl: string }
  | { k: 'done'; connection: ConnectionDto | null }
  | { k: 'failed'; error: string }

/**
 * Connect a wallet so the glasses can send from it: Sōba starts the pairing,
 * the wallet app approves (scan the QR, or tap through on a phone), and from
 * then on every send from the glasses arrives in the wallet for approval.
 * Gram uses TON Connect; Trust uses WalletConnect.
 */
export function WalletConnect({
  venue,
  presetMode,
  onDone,
}: {
  venue: WalletVenue
  presetMode?: Mode
  onDone: () => void
}) {
  const info = VENUES[venue]
  const [mode, setMode] = useState<Mode>(presetMode ?? 'test')
  const [app, setApp] = useState<TonApp>('gramwallet')
  const [state, setState] = useState<State>({ k: 'idle' })
  const phone = useMediaQuery('(max-width: 640px)')
  const client = useQueryClient()
  const walletName =
    venue === 'gram' ? (TON_APPS.find((a) => a.value === app)?.label ?? info.name) : info.name

  async function start() {
    setState({ k: 'starting' })
    try {
      if (venue === 'gram') {
        const r = await api<{ connectionId: string; link: string }>('/api/connections/gram/start', {
          method: 'POST',
          json: { mode, app },
        })
        setState({ k: 'waiting', connectionId: r.connectionId, link: r.link, openUrl: r.link })
      } else {
        const r = await api<{ connectionId: string; uri: string }>('/api/connections/trust/start', {
          method: 'POST',
          json: { mode },
        })
        setState({
          k: 'waiting',
          connectionId: r.connectionId,
          link: r.uri,
          openUrl: `https://link.trustwallet.com/wc?uri=${encodeURIComponent(r.uri)}`,
        })
      }
    } catch (err) {
      setState({ k: 'failed', error: friendlyError(err, 'Couldn’t start connecting. Try again.') })
    }
  }

  // Wait for the wallet's answer.
  const waitingId = state.k === 'waiting' ? state.connectionId : null
  useEffect(() => {
    if (!waitingId) return
    let stopped = false
    const timer = setInterval(async () => {
      const r = await api<{ status: 'waiting' | 'connected' | 'failed'; error?: string }>(
        `/api/connections/${waitingId}/pairing`,
      ).catch(() => null)
      if (stopped || !r || r.status === 'waiting') return
      clearInterval(timer)
      if (r.status === 'failed') {
        setState({ k: 'failed', error: r.error ?? 'The wallet didn’t connect. Try again.' })
        return
      }
      const list = await api<{ connections: ConnectionDto[] }>('/api/connections').catch(() => null)
      void client.invalidateQueries({ queryKey: ['connections'] })
      void client.invalidateQueries({ queryKey: ['portfolio'] })
      void client.invalidateQueries({ queryKey: ['activity'] })
      setState({ k: 'done', connection: list?.connections.find((c) => c.id === waitingId) ?? null })
    }, POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [waitingId, client])

  if (state.k === 'done') {
    const c = state.connection
    const address = c ? (typeof c.meta.address === 'string' ? c.meta.address : c.accountRef) : null
    const chains = c && Array.isArray(c.meta.chains) ? c.meta.chains.length : null
    return (
      <SafetyReceipt
        title={`${info.name} ${mode === 'test' ? 'Practice' : 'Live'} connected`}
        accountRef={address ? `Wallet ${shortAddress(address)}` : undefined}
        report={[
          {
            label: venue === 'gram' ? 'Connected over TON Connect' : 'Connected over WalletConnect',
            status: 'pass',
          },
          {
            label: 'Sōba can’t move anything by itself',
            status: 'pass',
            detail: `Every send from your glasses waits for your approval in ${walletName}`,
          },
          venue === 'gram'
            ? { label: mode === 'test' ? 'TON testnet' : 'TON mainnet', status: 'info' }
            : {
                label: `${chains ?? 'Some'} network${chains === 1 ? '' : 's'} allowed by your wallet`,
                status: 'info',
                detail: 'Sends only go to networks your wallet allowed',
              },
          {
            label: 'Add contacts to send',
            status: 'info',
            detail: 'On Apps, under this wallet: name, address and the amount to send',
          },
        ]}
        actions={
          <>
            <CommandButton onClick={onDone}>Add contacts</CommandButton>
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
              { value: 'test', label: `Practice · ${info.test.label}` },
              { value: 'live', label: 'Live' },
            ]}
          />
        )}
        <p className="text-[14px] text-caption">
          {mode === 'test'
            ? venue === 'gram'
              ? 'Practice uses TON testnet: switch your wallet to testnet first.'
              : 'Practice uses test networks (Sepolia, Base Sepolia and others). Your wallet must allow them.'
            : 'Your real wallet. Every send needs your approval in the wallet app.'}
        </p>
        {mode === 'test' && venue === 'gram' && (
          <details className="group text-[13px] text-caption">
            <summary className="touch-target w-fit cursor-pointer list-none font-medium hover:text-headline">
              How?
            </summary>
            <p className="mt-2">
              In Gram Wallet and My Wallet: Settings, tap the app version five times, then switch to Testnet.
              In Keeper: Settings, tap the logo five times, then Dev menu, Switch to Testnet.
            </p>
          </details>
        )}
      </div>

      {venue === 'gram' && state.k !== 'waiting' && (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-medium text-caption">Wallet</p>
          <SegmentedControl
            label="TON wallet"
            value={app}
            onChange={(next) => setApp(next as TonApp)}
            options={TON_APPS.map((a) => ({ value: a.value, label: a.label }))}
          />
        </div>
      )}

      {state.k === 'waiting' ? (
        <div className="flex flex-col gap-5">
          {!phone && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-[15px] text-body">Scan with your phone’s camera or {walletName}.</p>
              <div
                aria-label={`QR code to connect ${walletName}`}
                role="img"
                className="w-[220px] rounded-[16px] bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: uqr returns a self-contained SVG of the link Sōba made
                dangerouslySetInnerHTML={{ __html: renderSVG(state.link, { border: 0 }) }}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <a href={state.openUrl} className={buttonClasses(phone ? 'primary' : 'secondary')}>
              <Smartphone aria-hidden className="size-4" /> Open {walletName}
            </a>
            <CopyButton label="Copy link" text={state.link} size="sm" />
          </div>
          <p role="status" className="flex items-center gap-2 text-[14px] text-caption">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Waiting for {walletName}. Approve the connection there.
          </p>
          <button
            type="button"
            onClick={() => setState({ k: 'idle' })}
            className="touch-target w-fit text-[13px] text-caption hover:text-headline"
          >
            Start again
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <CommandButton onClick={() => void start()} disabled={state.k === 'starting'}>
            {state.k === 'starting' ? 'Starting…' : `Connect ${walletName}`}
          </CommandButton>
          {state.k === 'failed' && (
            <p role="alert" className="text-[14px] text-down">
              {state.error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
