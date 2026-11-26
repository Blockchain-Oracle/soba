'use client'

import { useMutation } from '@tanstack/react-query'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LiveProvider } from '@/components/app/live'
import { Logo } from '@/components/brand/logo'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { api } from '@/lib/api'
import { authClient, isGuest } from '@/lib/auth-client'
import { useActivity, usePortfolio, useShortcuts } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { SandboxPhone } from './sandbox-phone'
import { SandboxStage } from './sandbox-stage'
import { type Coin, progress, type Signals, STORIES } from './stories'
import { StoryRail } from './story-rail'
import { useVirtualGlasses } from './use-virtual-glasses'
import { type ChartLine, WhatIfChart } from './what-if-chart'

interface Started {
  connectionId: string
  endsAt: number
  offsets: Partial<Record<Coin, number>>
}

/** While dragging, the account re-prices at most this often (the API allows 120 a minute). */
const NUDGE_EVERY_MS = 250
const COINS: Coin[] = ['BTC', 'ETH', 'SOL']
const DONE_KEY = 'soba.sandbox.done'
/** A finished story's last tick stays on screen this long before the next story opens. */
const NEXT_STORY_MS = 1_500

/**
 * /sandbox (plan R5-6): a visitor becomes a guest (no sign-up) with a paper
 * Hyperliquid account priced live from Mainnet, and gets the real product:
 * virtual glasses on the real socket, the real app on a phone, and a chart
 * whose "what if" line moves the price the whole engine sees.
 */
export function SandboxPage() {
  const session = authClient.useSession()
  const [refused, setRefused] = useState<string | null>(null)
  const signing = useRef(false)
  const guest = isGuest(session.data?.user)

  // No session: become a guest (once, even under React's double effects).
  useEffect(() => {
    if (session.isPending || session.data || signing.current) return
    signing.current = true
    void authClient.signIn.anonymous().then(({ error }) => {
      if (error) setRefused(error.message ?? 'The sandbox can’t open right now. Try again soon.')
      void session.refetch()
    })
  }, [session])

  const start = useMutation({ mutationFn: () => api<Started>('/api/sandbox/start', { method: 'POST' }) })
  const { mutate } = start
  useEffect(() => {
    if (guest) mutate()
  }, [guest, mutate])

  if (refused) return <Gate title="Not right now" body={refused} />
  if (session.data && !guest)
    return (
      <Gate
        title="You’re signed in"
        body="The sandbox is for visitors. Your own accounts have Practice mode for the same thing."
        action={{ href: ROUTES.app, label: 'Open your app' }}
      />
    )
  if (start.error) return <Gate title="The sandbox didn’t open" body={start.error.message} />
  if (!start.data) return <Opening />
  return (
    <LiveProvider source="me">
      <Room started={start.data} />
    </LiveProvider>
  )
}

function Room({ started }: { started: Started }) {
  const glasses = useVirtualGlasses(true)
  const portfolio = usePortfolio('me')
  const activity = useActivity('all', 50)
  const shortcuts = useShortcuts()
  const [offsets, setOffsets] = useState<Partial<Record<Coin, number>>>(started.offsets)
  const [current, setCurrent] = useState(STORIES[0]!.id)
  const [coin, setCoin] = useState<Coin>(STORIES[0]!.coin)
  const [done, setDone] = useStickyDone()
  const sent = useRef(0)

  const rows = useMemo(() => activity.data?.pages.flatMap((p) => p.activity) ?? [], [activity.data])
  const signals: Signals = { offsets, activity: rows, shortcuts: shortcuts.data?.items }

  // Steps only ever tick forward: moving a price back never un-does a story.
  useEffect(() => {
    const next: Record<string, number> = {}
    for (const story of STORIES) next[story.id] = progress(story, signals).done
    setDone((was) => {
      const merged = { ...was }
      let changed = false
      for (const [id, n] of Object.entries(next)) {
        if (n > (merged[id] ?? 0)) {
          merged[id] = n
          changed = true
        }
      }
      return changed ? merged : was
    })
  })

  const story = STORIES.find((s) => s.id === current) ?? STORIES[0]!
  const nextStep = story.steps[done[story.id] ?? 0]
  // A step that waits for an alert can't be seen from a Result or a review (alerts wait there):
  // light Double-tap first, to go back.
  const cue =
    nextStep?.cue === 'chart' && !glasses.passive && glasses.voice === 'off'
      ? 'double'
      : (nextStep?.cue ?? null)

  const pick = (id: string) => {
    setCurrent(id)
    const s = STORIES.find((x) => x.id === id)
    if (s) setCoin(s.coin)
  }

  // A finished story opens the next unfinished one (a moment later, so its last tick is seen).
  const finished = (done[current] ?? 0) >= story.steps.length
  const following = STORIES.find((s) => (done[s.id] ?? 0) < s.steps.length)?.id
  useEffect(() => {
    if (!finished || !following || following === current) return
    const timer = setTimeout(() => {
      setCurrent(following)
      const s = STORIES.find((x) => x.id === following)
      if (s) setCoin(s.coin)
    }, NEXT_STORY_MS)
    return () => clearTimeout(timer)
  }, [finished, following, current])

  const nudge = useCallback((symbol: Coin, offset: number, final: boolean) => {
    setOffsets((o) => ({ ...o, [symbol]: offset }))
    const now = Date.now()
    if (!final && now - sent.current < NUDGE_EVERY_MS) return
    sent.current = now
    void api('/api/sandbox/nudge', { method: 'POST', json: { symbol, offset } }).catch(() => {})
  }, [])

  const position = portfolio.data?.connections.flatMap((c) => c.positions).find((p) => p.symbol === coin)
  const lines: ChartLine[] = useMemo(() => {
    if (!position) return []
    const out: ChartLine[] = [{ price: position.entryPrice, label: 'Entry', kind: 'entry' }]
    if (position.liquidationPrice)
      out.push({ price: position.liquidationPrice, label: 'Liquidation', kind: 'liq' })
    if (position.stopPrice) out.push({ price: position.stopPrice, label: 'Stop', kind: 'stop' })
    if (position.takeProfitPrice)
      out.push({ price: position.takeProfitPrice, label: 'Target', kind: 'target' })
    return out
  }, [position])

  const chart = (
    <section aria-label="What if the price moves" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Coin"
          size="sm"
          options={COINS.map((c) => ({ value: c, label: c }))}
          value={coin}
          onChange={(v) => setCoin(v as Coin)}
        />
        <p className="text-xs text-muted-ink">
          {position ? (
            <>
              {position.side === 'long' ? 'Long' : 'Short'} {Math.round(position.leverage)}× ·{' '}
              <span className={position.unrealizedPnlUsd >= 0 ? 'text-up' : 'text-down'}>
                {position.unrealizedPnlUsd >= 0 ? '+' : '−'}$
                {Math.abs(position.unrealizedPnlUsd).toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </span>
              {position.liquidationDistancePct !== null &&
                ` · ${position.liquidationDistancePct.toFixed(1)}% from liquidation`}
            </>
          ) : (
            'No position · drag to test shortcuts'
          )}
        </p>
      </div>
      <WhatIfChart
        key={coin}
        coin={coin}
        offset={offsets[coin] ?? 0}
        onOffset={(o, final) => nudge(coin, o, final)}
        lines={lines}
        className={cn('h-60 rounded-xl', cue === 'chart' && 'cue-ring')}
      />
      <p className="text-2xs text-faint">
        Live Hyperliquid prices. Drag the green line: your practice account moves with it, and so does
        everything Sōba watches.
      </p>
    </section>
  )

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <Header endsAt={started.endsAt} />
      {/* A phone reads it top to bottom: the glasses, what to do, the chart, the app. */}
      <main className="mx-auto grid w-full max-w-[1500px] flex-1 items-start gap-6 px-4 pt-4 pb-10 [grid-template-areas:'stage'_'rail'_'chart'_'phone'] lg:grid-cols-[280px_minmax(0,1fr)] lg:[grid-template-areas:'rail_stage'_'rail_chart'_'phone_phone'] xl:grid-cols-[280px_minmax(0,1fr)_360px] xl:[grid-template-areas:'rail_stage_phone'_'rail_chart_phone']">
        <StoryRail
          stories={STORIES}
          done={done}
          current={current}
          onPick={pick}
          className="[grid-area:rail] lg:sticky lg:top-20"
        />
        <SandboxStage glasses={glasses} cue={cue} className="min-w-0 [grid-area:stage]" />
        <div className="min-w-0 [grid-area:chart]">{chart}</div>
        <aside
          aria-label="The Sōba app on a phone"
          className="flex min-w-0 flex-col gap-2 [grid-area:phone] xl:sticky xl:top-20"
        >
          <SandboxPhone lit={cue === 'phone'} maxHeight={760} />
          <p className="text-center text-2xs text-faint">The real app, signed in as you. Try Shortcuts.</p>
        </aside>
      </main>
    </div>
  )
}

function Header({ endsAt }: { endsAt: number }) {
  const left = useMinutesLeft(endsAt)
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-4">
        <Logo />
        <span className="rounded-full bg-lens/12 px-2 py-0.5 text-2xs font-semibold text-lens">Sandbox</span>
        <p className="hidden text-xs text-muted-ink sm:block">
          Practice money, live prices{left !== null ? ` · ${left} min left` : ''}
        </p>
        <Link
          href={`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.shortcuts)}`}
          className="ml-auto rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90"
        >
          Sign up free
        </Link>
      </div>
    </header>
  )
}

function useMinutesLeft(endsAt: number): number | null {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now === null ? null : Math.max(0, Math.ceil((endsAt - now) / 60_000))
}

/** Stories done, remembered in this browser for the guest's hour (a reload keeps the ticks). */
function useStickyDone(): [
  Record<string, number>,
  (f: (was: Record<string, number>) => Record<string, number>) => void,
] {
  const [done, setDone] = useState<Record<string, number>>({})
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DONE_KEY) ?? '{}') as Record<string, number>
      setDone((was) => ({ ...saved, ...was }))
    } catch {}
  }, [])
  const update = useCallback((f: (was: Record<string, number>) => Record<string, number>) => {
    setDone((was) => {
      const next = f(was)
      if (next !== was)
        try {
          sessionStorage.setItem(DONE_KEY, JSON.stringify(next))
        } catch {}
      return next
    })
  }, [])
  return [done, update]
}

function Opening() {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-lens" />
        <p className="text-sm text-muted-ink">Setting up your practice account...</p>
      </div>
    </div>
  )
}

function Gate({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: { href: string; label: string }
}) {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-4">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <Logo />
        <h1 className="text-lg font-semibold text-ink">{title}</h1>
        <p className="text-sm text-muted-ink">{body}</p>
        {action && (
          <Link href={action.href} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-canvas">
            {action.label}
          </Link>
        )}
      </div>
    </div>
  )
}
