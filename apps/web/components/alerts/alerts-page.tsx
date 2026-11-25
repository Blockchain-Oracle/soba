'use client'

import { ALERTS, type AlertSettings, type GlassesSettings, NANSEN } from '@soba/core'
import { BellOff, BellRing } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { CommandButton } from '@/components/ui/command-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { friendlyError } from '@/lib/api'
import { clock } from '@/lib/format'
import { useAlertPrefs, useMute, useSaveGlassesSettings } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { Watchlist } from './watchlist'

/**
 * Alerts (G3, G5, W6): what you watch, when the lens interrupts you about your
 * positions, and mute. Alerts fire while Sōba is open on your glasses or here,
 * and every one lands in Activity.
 */
export function AlertsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-heading text-headline">Alerts</h1>
          <p className="text-support mt-1 text-caption">
            What your glasses tell you about, and what you watch.
          </p>
        </div>
        <MuteControl />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Watchlist />
        <div className="flex flex-col gap-5">
          <PositionRules />
          <p className="px-1 text-[13px] text-caption">
            Alerts show on your glasses and on this website while Sōba is open on either. Every one is kept in{' '}
            <Link
              href={`${ROUTES.activity}?kind=alerts`}
              className="touch-target font-medium text-command underline-offset-2 hover:underline focus-visible:underline"
            >
              Activity
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  )
}

/** Mute for 15 minutes, or say until when alerts are muted and offer to unmute. */
function MuteControl() {
  const prefs = useAlertPrefs()
  const mute = useMute()
  const until = prefs.data?.mutedUntil ?? null
  if (prefs.isPending) return <div className="h-9 w-36 animate-pulse rounded-[12px] bg-control" />
  return (
    <div className="flex items-center gap-2" role="status">
      {until !== null ? (
        <>
          <span className="inline-flex h-9 items-center gap-2 rounded-[12px] bg-warn-soft px-3 text-[14px] font-medium text-warn">
            <BellOff className="size-4" aria-hidden />
            Muted till {clock(until)}
          </span>
          <CommandButton
            variant="secondary"
            size="sm"
            onClick={() => mute.mutate(false)}
            disabled={mute.isPending}
          >
            Unmute
          </CommandButton>
        </>
      ) : (
        <CommandButton
          variant="secondary"
          size="sm"
          onClick={() => mute.mutate(true)}
          disabled={mute.isPending}
        >
          <BellOff className="size-4" aria-hidden />
          Mute {ALERTS.muteMs / 60_000} min
        </CommandButton>
      )}
    </div>
  )
}

interface Rule {
  key: keyof AlertSettings
  title: string
  /** What fires it, in a few words. */
  when: (value: number) => string
  choices?: readonly number[]
  unit?: (n: number) => string
  /** The settings field the choice sets. */
  field?: 'withinPct' | 'pct' | 'points'
}

const RULES: Rule[] = [
  {
    key: 'liquidation',
    title: 'Near liquidation',
    when: (v) => `A position gets within ${v}% of its liquidation price`,
    choices: ALERTS.liqChoices,
    unit: (n) => `${n}%`,
    field: 'withinPct',
  },
  {
    key: 'move',
    title: 'Big move',
    when: (v) => `A position’s return on margin moves ${v} points`,
    choices: ALERTS.moveChoices,
    unit: (n) => `${n}%`,
    field: 'pct',
  },
  {
    key: 'odds',
    title: 'Bet odds move',
    when: (v) => `A bet’s odds move ${v}¢ either way`,
    choices: ALERTS.oddsChoices,
    unit: (n) => `${n}¢`,
    field: 'points',
  },
  {
    key: 'fills',
    title: 'Order filled',
    when: () => 'An order fills outside Sōba (in the venue’s app or a bot)',
  },
  {
    key: 'calls',
    title: 'Telegram call',
    when: () => 'A call you sent the Sōba bot arrives (it also waits on the deck)',
  },
  {
    key: 'walletMoves',
    title: 'Wallet moves',
    when: () => `Money moves in or out of your Live Trust Wallet ($${NANSEN.walletAlertMinUsd} or more)`,
  },
]

/**
 * When the lens interrupts you about what you hold (Mercury's alert settings:
 * a switch per rule, its line right under it). Saved as you change it.
 */
function PositionRules() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const [error, setError] = useState<string | null>(null)
  const settings = prefs.data?.settings

  const update = (next: GlassesSettings) => {
    setError(null)
    save.mutate(next, { onError: (err) => setError(friendlyError(err, 'Couldn’t save that. Try again.')) })
  }

  return (
    <section aria-labelledby="rules" className="panel p-5 sm:p-6">
      <h2 id="rules" className="flex items-center gap-2 text-[16px] font-bold text-headline">
        <BellRing className="size-4 text-command" aria-hidden />
        On your positions
      </h2>
      <p className="text-support mt-1 text-caption">For every app you connect, in Live and Practice.</p>
      {!settings ? (
        <div className="mt-4 flex flex-col gap-3" role="status" aria-label="Loading alert settings">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-[12px] bg-control" />
          ))}
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-rule">
          {RULES.map((rule) => {
            const current = settings.alerts[rule.key] as { on: boolean } & Record<string, number | boolean>
            const value = rule.field ? (current[rule.field] as number) : 0
            const set = (patch: Record<string, number | boolean>) =>
              update({ ...settings, alerts: { ...settings.alerts, [rule.key]: { ...current, ...patch } } })
            return (
              <li key={rule.key} className="flex flex-col gap-3 py-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-headline">{rule.title}</p>
                    <p className={cn('text-[13px]', current.on ? 'text-caption' : 'text-dim')}>
                      {rule.when(value)}
                    </p>
                  </div>
                  <Switch checked={current.on} onChange={(on) => set({ on })} label={rule.title} />
                </div>
                {rule.choices && rule.field && current.on && (
                  <SegmentedControl
                    size="sm"
                    label={`${rule.title}: how much`}
                    options={rule.choices.map((n) => ({
                      value: String(n),
                      label: rule.unit?.(n) ?? String(n),
                    }))}
                    value={String(value)}
                    onChange={(v) => rule.field && set({ [rule.field]: Number(v) })}
                    className="w-fit max-w-full"
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-down">
          {error}
        </p>
      )}
    </section>
  )
}
