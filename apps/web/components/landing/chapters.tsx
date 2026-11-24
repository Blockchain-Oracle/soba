'use client'

import { ArrowRight } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { demoFrames } from '@/components/lens/demo-session'
import { Lens } from '@/components/lens/lens'

/** Neon's chapter grid: a left rail (label + big dim numeral) beside the narrative column. */
export function Chapter({
  id,
  number,
  label,
  title,
  explanation,
  children,
}: {
  id?: string
  number: string
  label: string
  title: string
  explanation: string
  children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-20 border-b border-edge">
      <div className="mx-auto grid max-w-[1856px] gap-8 px-5 py-20 md:px-8 md:py-32 lg:grid-cols-[352px_minmax(0,1fr)]">
        <div className="flex items-end gap-4 lg:flex-col lg:items-start lg:justify-between">
          <p className="eyebrow">{label}</p>
          <p className="chapter-number" aria-hidden>
            {number}
          </p>
        </div>
        <div className="flex flex-col gap-14 md:gap-16">
          <h2 className="display max-w-[1024px] text-[32px] sm:text-[44px] lg:indent-24">
            {title} <span className="dim">{explanation}</span>
          </h2>
          {children}
        </div>
      </div>
    </section>
  )
}

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {children}
      <p className="eyebrow">{label}</p>
    </div>
  )
}

export function HowItWorks() {
  const [f] = useState(demoFrames)
  return (
    <div id="how">
      <Chapter
        number="01"
        label="Glance"
        title="One line, the one thing."
        explanation="Total PnL, open positions and the closest liquidation. The riskiest position is always the next swipe."
      >
        <div className="grid gap-8 md:grid-cols-3">
          <Frame label="Session · across every app">
            <Lens view={f.session} />
          </Frame>
          <Frame label="Position · riskiest first">
            <Lens view={f.position} />
          </Frame>
          <Frame label="Alert · only when it matters">
            <Lens view={f.alert} />
          </Frame>
        </div>
      </Chapter>

      <Chapter
        number="02"
        label="Act"
        title="Tap, read back, confirm."
        explanation="Presets only: close a share, move a stop, add margin. Nothing leaves until you confirm the read-back."
      >
        <ol className="grid gap-x-3 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { view: f.actions, label: '1 · Tap: pick a preset' },
            { view: f.confirm, label: '2 · Read back: exact size and price' },
            { view: f.sending, label: '3 · Tap again: it sends' },
            { view: f.receipt, label: '4 · The venue’s own receipt' },
          ].map((step, i, all) => (
            <li key={step.label} className="relative">
              <Frame label={step.label}>
                <Lens view={step.view} />
              </Frame>
              {i < all.length - 1 && (
                <ArrowRight
                  aria-hidden
                  className="absolute top-[24%] -right-3 z-10 size-4 text-outline max-xl:hidden"
                />
              )}
            </li>
          ))}
        </ol>
      </Chapter>
    </div>
  )
}
