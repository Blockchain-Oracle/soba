'use client'

import { PRESET_CHOICES, type Presets } from '@soba/core'
import { useState } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { friendlyError } from '@/lib/api'
import { useAlertPrefs, useSaveGlassesSettings } from '@/lib/queries'
import { cn } from '@/lib/utils'

/**
 * The sizes the glasses offer on a tap (no typing on the lens): which closes,
 * how much margin, how far a stop, how much more of a bet. Saved as you pick;
 * cards on the lens change at once.
 */
export function ActionSizes() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const [error, setError] = useState<string | null>(null)
  const settings = prefs.data?.settings

  if (!settings) {
    return (
      <section aria-label="Action sizes" className="panel p-5 sm:p-6" role="status">
        <div className="h-48 animate-pulse rounded-[12px] bg-control" />
      </section>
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
  const toggleClose = (percent: number) => {
    const on = presets.closePercents.includes(percent)
    const next = on ? presets.closePercents.filter((p) => p !== percent) : [...presets.closePercents, percent]
    if (next.length === 0 || next.length > PRESET_CHOICES.maxClose) return
    set({ closePercents: [...next].sort((a, b) => a - b) })
  }
  const closeFull = presets.closePercents.length >= PRESET_CHOICES.maxClose
  const closeLabels = presets.closePercents.map((p) => (p === 100 ? 'Close all' : `Close ${p}%`))

  return (
    <section aria-labelledby="sizes" className="panel p-5 sm:p-6">
      <h2 id="sizes" className="text-[16px] font-bold text-headline">
        Action sizes
      </h2>
      <p className="text-support mt-1 text-caption">
        What a tap on your glasses does. Every one is read back first.
      </p>

      <div className="mt-4 flex flex-col divide-y divide-rule">
        <fieldset className="flex flex-col gap-2.5 pb-4">
          <legend className="text-[15px] font-semibold text-headline">Close a position</legend>
          <p className="text-[13px] text-caption">
            Up to {PRESET_CHOICES.maxClose}. On the lens: {closeLabels.join(' · ')}
          </p>
          <div className="flex flex-wrap gap-2">
            {PRESET_CHOICES.closePercents.map((percent) => {
              const on = presets.closePercents.includes(percent)
              const blocked = !on && closeFull
              const last = on && presets.closePercents.length === 1
              return (
                <button
                  key={percent}
                  type="button"
                  aria-pressed={on}
                  disabled={blocked || last}
                  onClick={() => toggleClose(percent)}
                  className={cn(
                    'touch-target num h-9 min-w-14 rounded-[10px] px-3 text-[14px] font-medium transition-colors',
                    on
                      ? 'bg-command text-on-command'
                      : 'bg-control text-body shadow-[inset_0_0_0_1px_var(--soba-field)] hover:text-headline',
                    (blocked || last) && 'cursor-not-allowed opacity-50',
                  )}
                >
                  {percent === 100 ? 'All' : `${percent}%`}
                </button>
              )
            })}
          </div>
        </fieldset>

        <SizeRow
          title="Add or remove margin"
          note="Isolated positions only"
          options={PRESET_CHOICES.marginStepUsd.map((n) => ({ value: String(n), label: `$${n}` }))}
          value={String(presets.marginStepUsd)}
          onChange={(v) => set({ marginStepUsd: Number(v) })}
        />
        <SizeRow
          title="Stop distance"
          note="From the mark price; the stop closes the whole position"
          options={PRESET_CHOICES.stopDistancePct.map((n) => ({ value: String(n), label: `${n}%` }))}
          value={String(presets.stopDistancePct)}
          onChange={(v) => set({ stopDistancePct: Number(v) })}
        />
        <SizeRow
          title="Buy more of a bet"
          note="Polymarket, Live with trading on"
          options={PRESET_CHOICES.buyMoreUsd.map((n) => ({ value: String(n), label: `$${n}` }))}
          value={String(presets.buyMoreUsd)}
          onChange={(v) => set({ buyMoreUsd: Number(v) })}
        />
        <SizeRow
          title="Copy a Telegram call"
          note="The margin each copy puts in"
          options={PRESET_CHOICES.copyMarginUsd.map((n) => ({ value: String(n), label: `$${n}` }))}
          value={String(presets.copyMarginUsd)}
          onChange={(v) => set({ copyMarginUsd: Number(v) })}
        />
        <SizeRow
          title="Most leverage on a copy"
          note="The call’s leverage, never more than this"
          options={PRESET_CHOICES.copyMaxLeverage.map((n) => ({ value: String(n), label: `${n}x` }))}
          value={String(presets.copyMaxLeverage)}
          onChange={(v) => set({ copyMaxLeverage: Number(v) })}
        />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-down">
          {error}
        </p>
      )}
    </section>
  )
}

function SizeRow({
  title,
  note,
  options,
  value,
  onChange,
}: {
  title: string
  note: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-2.5 py-4 last:pb-0">
      <div>
        <p className="text-[15px] font-semibold text-headline">{title}</p>
        <p className="text-[13px] text-caption">{note}</p>
      </div>
      <SegmentedControl
        size="sm"
        label={title}
        options={options}
        value={value}
        onChange={onChange}
        className="w-fit max-w-full"
      />
    </div>
  )
}
