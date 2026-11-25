'use client'

import { type MicSource, VOICE } from '@soba/core'
import { Mic } from 'lucide-react'
import { useState } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { friendlyError } from '@/lib/api'
import { useAlertPrefs, useSaveGlassesSettings } from '@/lib/queries'

/** What voice understands, by kind. Real commands the server handles, word for word. */
const EXAMPLES = [
  { kind: 'Ask', says: ['How’s my PnL?', 'How close is my ETH to liquidation?', 'What’s SOL at?'] },
  { kind: 'Act', says: ['Close half my ETH', 'Add $50 margin to BTC', 'Sell all my Yes'] },
  { kind: 'Alert', says: ['Alert me if BTC hits 70k'] },
] as const

const MIC_OPTIONS = [
  { value: 'glasses', label: 'Glasses' },
  { value: 'phone', label: 'Phone' },
]

/**
 * Voice (S09): hold the temple and speak. What it understands, how it stays
 * safe (a read-back, then a tap), and which microphone it listens with.
 */
export function VoiceSettings() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const [error, setError] = useState<string | null>(null)
  const settings = prefs.data?.settings

  if (!settings) {
    return (
      <section aria-label="Voice" className="panel p-5 sm:p-6" role="status">
        <div className="h-40 animate-pulse rounded-[12px] bg-control" />
      </section>
    )
  }

  const setMic = (mic: MicSource) => {
    setError(null)
    save.mutate(
      { ...settings, voice: { mic } },
      { onError: (err) => setError(friendlyError(err, 'Couldn’t save that. Try again.')) },
    )
  }

  return (
    <section aria-labelledby="voice" className="panel p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-soft text-command"
        >
          <Mic className="size-4" />
        </span>
        <div>
          <h2 id="voice" className="text-[16px] font-bold text-headline">
            Voice
          </h2>
          <p className="text-support mt-0.5 text-caption">
            Hold the temple and speak. Let go to see the answer.
          </p>
        </div>
      </div>

      {prefs.data?.voice === false && (
        <p role="status" className="mt-3 rounded-[12px] bg-control px-3 py-2 text-[13px] text-caption">
          Voice isn’t set up on this server yet: it needs its speech and OpenAI keys.
        </p>
      )}

      <dl className="mt-3">
        {EXAMPLES.map((group) => (
          <div key={group.kind} className="flex gap-4 border-b border-edge py-2.5 last:border-b-0">
            <dt className="w-12 shrink-0 pt-1 text-sm font-medium text-headline">{group.kind}</dt>
            <dd className="flex min-w-0 flex-wrap gap-1.5">
              {group.says.map((phrase) => (
                <span key={phrase} className="rounded-[8px] bg-control px-2 py-1 text-[13px] text-body">
                  “{phrase}”
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[13px] text-caption">
        Trades and alerts show a read-back first, and nothing is sent until you tap. Spoken amounts go up to $
        {VOICE.maxUsd.toLocaleString('en-US')}.
      </p>

      <div className="mt-4 flex flex-col gap-2.5 border-t border-rule pt-4">
        <div>
          <p className="text-[15px] font-semibold text-headline">Microphone</p>
          <p className="text-[13px] text-caption">The glasses’ own mic, or your phone’s</p>
        </div>
        <SegmentedControl
          size="sm"
          label="Microphone"
          options={MIC_OPTIONS}
          value={settings.voice.mic}
          onChange={(value) => setMic(value === 'phone' ? 'phone' : 'glasses')}
          className="w-fit max-w-full"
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
