'use client'

import { PRESET_CHOICES, type Presets } from '@soba/core'
import { useState } from 'react'
import { Card, CardHeader } from '@/components/ui/card'
import { type Choice, ChoiceMenu, MultiChoiceMenu } from '@/components/ui/choice-menu'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { friendlyError } from '@/lib/api'
import { useAlertPrefs, useSaveGlassesSettings } from '@/lib/queries'

const usd = (list: readonly number[]): Choice[] => list.map((n) => ({ value: String(n), label: `$${n}` }))
const pct = (list: readonly number[]): Choice[] => list.map((n) => ({ value: String(n), label: `${n}%` }))
const times = (list: readonly number[]): Choice[] => list.map((n) => ({ value: String(n), label: `${n}x` }))

/** One preset, one line: what it is, and its value in a menu. */
type SingleKey = Exclude<keyof Presets, 'closePercents'>
const ROWS: { key: SingleKey; title: string; options: Choice[] }[] = [
  { key: 'openMarginUsd', title: 'Open a position with', options: usd(PRESET_CHOICES.openMarginUsd) },
  { key: 'openLeverage', title: 'Open at leverage', options: times(PRESET_CHOICES.openLeverage) },
  { key: 'stopDistancePct', title: 'Stop distance', options: pct(PRESET_CHOICES.stopDistancePct) },
  { key: 'targetDistancePct', title: 'Target distance', options: pct(PRESET_CHOICES.targetDistancePct) },
  { key: 'marginStepUsd', title: 'Add or remove margin', options: usd(PRESET_CHOICES.marginStepUsd) },
  { key: 'swapUsd', title: 'Swap or move money', options: usd(PRESET_CHOICES.swapUsd) },
  { key: 'buyMoreUsd', title: 'Buy more of a bet', options: usd(PRESET_CHOICES.buyMoreUsd) },
  { key: 'copyMarginUsd', title: 'Copy a Telegram call with', options: usd(PRESET_CHOICES.copyMarginUsd) },
  {
    key: 'copyMaxLeverage',
    title: 'Most leverage on a copy',
    options: times(PRESET_CHOICES.copyMaxLeverage),
  },
]

const CLOSE: Choice[] = PRESET_CHOICES.closePercents.map((n) => ({
  value: String(n),
  label: n === 100 ? 'All' : `${n}%`,
}))

/**
 * What a tap on the glasses does (there's no typing on the lens): the sizes
 * each action offers. One line each,
 * saved as you pick; the lens changes at once, and every action is read back
 * before it's sent.
 */
export function ActionSizes() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const [error, setError] = useState<string | null>(null)
  const settings = prefs.data?.settings

  if (!settings) {
    return (
      <Card>
        <Loading label="Loading your settings" className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </Loading>
      </Card>
    )
  }
  const presets = settings.presets
  const commit = (next: typeof settings) => {
    setError(null)
    save.mutate(next, { onError: (err) => setError(friendlyError(err, 'Couldn’t save that. Try again.')) })
  }
  const set = (patch: Partial<Presets>) => commit({ ...settings, presets: { ...presets, ...patch } })

  const row = 'flex min-h-12 items-center gap-3 py-1.5'
  return (
    <Card aria-labelledby="sizes-title">
      <CardHeader
        id="sizes-title"
        title="What one tap does"
        description="Every action shows a read-back before it’s sent."
        className="mb-1"
      />
      <ul className="divide-y divide-hairline">
        <li className={row}>
          <span className="flex-1 text-md text-ink">Close a position</span>
          <MultiChoiceMenu
            label="Close sizes on the lens"
            values={presets.closePercents.map(String)}
            options={CLOSE}
            max={PRESET_CHOICES.maxClose}
            onChange={(values) =>
              values.length > 0 && set({ closePercents: values.map(Number).sort((a, b) => a - b) })
            }
          />
        </li>
        {ROWS.map((r) => (
          <li key={r.key} className={row}>
            <span className="flex-1 text-md text-ink">{r.title}</span>
            <ChoiceMenu
              label={r.title}
              value={String(presets[r.key])}
              options={r.options}
              onChange={(v) => set({ [r.key]: Number(v) } as Partial<Presets>)}
            />
          </li>
        ))}
      </ul>
      {prefs.data?.voice === false && (
        <p className="mt-2 text-xs text-muted-ink">Voice needs its speech and OpenAI keys on this server.</p>
      )}
      {error && (
        <InlineAlert tone="error" className="mt-2">
          {error}
        </InlineAlert>
      )}
    </Card>
  )
}
