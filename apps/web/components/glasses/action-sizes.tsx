'use client'

import { formatUsd, GLYPH, type GlassView, type Position, PRESET_CHOICES, type Presets } from '@soba/core'
import {
  ArrowLeftRight,
  ChevronDown,
  type LucideIcon,
  Plus,
  Scissors,
  Send,
  Shield,
  Ticket,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { Card, CardHeader } from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { friendlyError } from '@/lib/api'
import { coinPrice } from '@/lib/format'
import { useAlertPrefs, usePortfolio, useSaveGlassesSettings } from '@/lib/queries'
import { cn } from '@/lib/utils'

type Key = keyof Presets
type TaskId = 'close' | 'protect' | 'open' | 'bet' | 'copy' | 'money'

const pct = (n: number) => `${n}%`
const dollars = (n: number) => `$${n.toLocaleString('en-US')}`
const times = (n: number) => `${n}x`

/** One choice group: a preset and its chips (a few words in front only when a task has several). */
interface Group {
  key: Key
  choices: readonly number[]
  label: (n: number) => string
  lead?: string
}

const TASKS: { id: TaskId; label: string; icon: LucideIcon; groups: Group[] }[] = [
  {
    id: 'close',
    label: 'Close',
    icon: Scissors,
    groups: [
      {
        key: 'closePercents',
        choices: PRESET_CHOICES.closePercents,
        label: (n) => (n === 100 ? 'All' : pct(n)),
      },
    ],
  },
  {
    id: 'protect',
    label: 'Protect',
    icon: Shield,
    groups: [
      { key: 'stopDistancePct', choices: PRESET_CHOICES.stopDistancePct, label: pct, lead: 'Stop' },
      { key: 'targetDistancePct', choices: PRESET_CHOICES.targetDistancePct, label: pct, lead: 'Target' },
      { key: 'marginStepUsd', choices: PRESET_CHOICES.marginStepUsd, label: dollars, lead: 'Margin' },
    ],
  },
  {
    id: 'open',
    label: 'New trade',
    icon: Plus,
    groups: [
      { key: 'openMarginUsd', choices: PRESET_CHOICES.openMarginUsd, label: dollars },
      { key: 'openLeverage', choices: PRESET_CHOICES.openLeverage, label: times },
    ],
  },
  {
    id: 'bet',
    label: 'Bet more',
    icon: Ticket,
    groups: [{ key: 'buyMoreUsd', choices: PRESET_CHOICES.buyMoreUsd, label: dollars }],
  },
  {
    id: 'copy',
    label: 'Copy a call',
    icon: Send,
    groups: [
      { key: 'copyMarginUsd', choices: PRESET_CHOICES.copyMarginUsd, label: dollars },
      { key: 'copyMaxLeverage', choices: PRESET_CHOICES.copyMaxLeverage, label: times, lead: 'up to' },
    ],
  },
  {
    id: 'money',
    label: 'Swap or move',
    icon: ArrowLeftRight,
    groups: [{ key: 'swapUsd', choices: PRESET_CHOICES.swapUsd, label: dollars }],
  },
]

const notional = (p: Position) => Math.abs(p.size) * p.markPrice

/** A closed task's current setting in a few characters: "25% · 50% · All", "$25 · 5x". */
function summary(t: (typeof TASKS)[number], s: Presets): string {
  return t.groups
    .map((g) =>
      g.key === 'closePercents'
        ? s.closePercents.map((n) => g.label(n)).join(' · ')
        : g.label(s[g.key] as number),
    )
    .join(' · ')
}

/** What the glasses show for a task with these sizes: your biggest position, or BTC as the example. */
function lensFor(task: TaskId, s: Presets, p: Position | null): GlassView {
  const symbol = p?.symbol ?? 'BTC'
  const price = p?.markPrice ?? 62_600
  const value = p ? notional(p) : 1000
  const long = p?.side !== 'short'
  const at = (away: number, up: boolean) => coinPrice(price * (1 + (up ? 1 : -1) * (away / 100)))
  const line = (text: string, i: number) => ({
    text: `${i === 0 ? GLYPH.pointer : GLYPH.choice} ${text}`,
    tone: i === 0 ? ('bright' as const) : ('normal' as const),
  })
  const view = (left: string, right: string, lines: string[], hint = 'Tap: review · Double-tap: back') => ({
    headerLeft: left,
    headerRight: right,
    body: lines.slice(0, 4).map(line),
    hint,
    freshness: 'live' as const,
  })
  switch (task) {
    case 'close':
      return view(
        `${symbol} ${p?.side ?? 'long'}`,
        formatUsd(value),
        s.closePercents.map((n) => `Close ${n === 100 ? 'all' : pct(n)} · ${formatUsd((value * n) / 100)}`),
      )
    case 'protect':
      return view(`${symbol} ${coinPrice(price)}`, 'Protect', [
        `Stop ${at(s.stopDistancePct, !long)} · ${pct(s.stopDistancePct)}`,
        `Target ${at(s.targetDistancePct, long)} · ${pct(s.targetDistancePct)}`,
        `Add ${dollars(s.marginStepUsd)} margin`,
      ])
    case 'open':
      return view(`${symbol} ${coinPrice(price)}`, 'New trade', [
        `Long ${dollars(s.openMarginUsd)} · ${times(s.openLeverage)}`,
        `Short ${dollars(s.openMarginUsd)} · ${times(s.openLeverage)}`,
        `Size ${dollars(s.openMarginUsd * s.openLeverage)}`,
      ])
    case 'bet':
      return view('Fed cuts in Dec · Yes', '62¢', [
        `Buy ${dollars(s.buyMoreUsd)} more`,
        'Sell half',
        'Sell all',
      ])
    case 'copy':
      return view('Call · BTC long', 'Telegram', [
        `Copy ${dollars(s.copyMarginUsd)} · up to ${times(s.copyMaxLeverage)}`,
        'Ignore',
      ])
    case 'money':
      return view('Binance', 'Money', [`Swap ${dollars(s.swapUsd)}`, `Move ${dollars(s.swapUsd)} to futures`])
  }
}

/**
 * Settings → Trading: what one tap does on the glasses and the website's
 * buttons (there's no typing on the lens). One row per task, its sizes as
 * chips; the lens beside it shows exactly what you'll be offered. Saved as
 * you tap; every action is still read back before it's sent.
 */
export function ActionSizes() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const portfolio = usePortfolio('me')
  const [error, setError] = useState<string | null>(null)
  const [task, setTask] = useState<TaskId>('close')
  const settings = prefs.data?.settings
  const biggest = useMemo(() => {
    const all = (portfolio.data?.connections ?? []).flatMap((c) => c.positions)
    return all.length ? all.reduce((a, b) => (notional(b) > notional(a) ? b : a)) : null
  }, [portfolio.data])

  if (!settings) {
    return (
      <Card>
        <Loading label="Loading your settings" className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </Loading>
      </Card>
    )
  }
  const presets = settings.presets
  const set = (patch: Partial<Presets>) => {
    setError(null)
    save.mutate(
      { ...settings, presets: { ...presets, ...patch } },
      { onError: (err) => setError(friendlyError(err, 'Couldn’t save that. Try again.')) },
    )
  }
  const pick = (g: Group, n: number) => {
    if (g.key !== 'closePercents') return set({ [g.key]: n } as Partial<Presets>)
    const now = presets.closePercents
    const next = now.includes(n) ? now.filter((x) => x !== n) : [...now, n]
    if (next.length === 0 || next.length > PRESET_CHOICES.maxClose) return
    set({ closePercents: next.sort((a, b) => a - b) })
  }
  const on = (g: Group, n: number) =>
    g.key === 'closePercents' ? presets.closePercents.includes(n) : presets[g.key] === n

  return (
    <Card aria-labelledby="sizes-title">
      <CardHeader
        id="sizes-title"
        title="What one tap does"
        description="Read back before anything is sent."
      />
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* One task open at a time; the others show only what they're set to. */}
        <ul className="flex flex-col divide-y divide-hairline">
          {TASKS.map((t) => {
            const open = task === t.id
            return (
              <li key={t.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setTask(t.id)}
                  className="flex w-full items-center gap-3 py-3 text-left"
                >
                  <t.icon className="size-4 shrink-0 text-muted-ink" aria-hidden />
                  <span className="flex-1 text-md font-medium text-ink">{t.label}</span>
                  {!open && <span className="num text-sm text-muted-ink">{summary(t, presets)}</span>}
                  <ChevronDown
                    className={cn('size-4 text-faint transition-transform', open && 'rotate-180')}
                    aria-hidden
                  />
                </button>
                {open && (
                  <fieldset aria-label={t.label} className="flex min-w-0 flex-col gap-2 pb-4 pl-7">
                    {t.groups.map((g) => (
                      <span key={g.key} className="flex flex-wrap items-center gap-1">
                        {g.lead && <span className="w-12 text-xs text-faint">{g.lead}</span>}
                        {g.choices.map((n) => (
                          <button
                            key={n}
                            type="button"
                            aria-pressed={on(g, n)}
                            onClick={() => pick(g, n)}
                            className={cn(
                              'num h-7 min-w-9 rounded-full px-2.5 text-xs font-medium transition-colors',
                              on(g, n)
                                ? 'accent-fill'
                                : 'text-muted-ink ring-1 ring-hairline ring-inset hover:text-ink',
                            )}
                          >
                            {g.label(n)}
                          </button>
                        ))}
                      </span>
                    ))}
                  </fieldset>
                )}
              </li>
            )
          })}
        </ul>
        <div className="order-first lg:order-none">
          <div className="lg:sticky lg:top-20">
            <GlassesDisplay
              view={lensFor(task, presets, biggest)}
              pose="lens"
              flatSwitch
              stageClassName="aspect-[16/9] rounded-lg"
            />
            <p className="mt-2 text-center text-xs text-faint">
              On your glasses{biggest ? ` · your ${biggest.symbol} ${biggest.side}` : ''}
            </p>
          </div>
        </div>
      </div>
      {error && (
        <InlineAlert tone="error" className="mt-3">
          {error}
        </InlineAlert>
      )}
    </Card>
  )
}
