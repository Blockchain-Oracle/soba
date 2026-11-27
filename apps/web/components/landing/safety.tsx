'use client'

import { Check, X } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { VENUE_LOGOS } from '@/lib/venues'
import { useLiveReadBack } from './live-screens'

/**
 * Safety as a benefit cluster (Kraken recipe): one wide split panel for the
 * strongest promise, two half panels below, a plain caveat outside the cards.
 */
export function Safety() {
  return (
    <section
      id="safety"
      aria-labelledby="safety-title"
      className="mx-auto max-w-[1284px] scroll-mt-24 px-4 pt-24 sm:pt-28"
    >
      <div className="mx-auto max-w-[828px] text-center">
        <h2 id="safety-title" className="text-heading text-ink">
          Built so nothing moves by accident
        </h2>
        <p className="text-support mt-3 text-muted-ink">
          Sōba never holds your money, and it can’t withdraw it.
        </p>
      </div>

      <div className="panel mt-8 grid grid-cols-1 overflow-hidden md:grid-cols-2">
        <div className="flex items-center justify-center bg-raised p-6 sm:p-10">
          <KeyReceipt />
        </div>
        <div className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
          <h3 className="text-card-heading max-w-[404px] text-ink">Keys that trade, never withdraw</h3>
          <p className="mt-3 max-w-[404px] text-base text-muted-ink">
            Sōba asks the exchange what a key can do and refuses any key that could move money out. Keys are
            encrypted, and Sōba asks you to lock them to its server.
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
        <article className="panel flex flex-col overflow-hidden">
          <div className="p-7">
            <h3 className="text-card-heading text-ink">Practice first</h3>
            <p className="mt-2 text-base text-muted-ink">
              Apps with a practice world keep a Real and a Practice login. One switch moves the website and
              your glasses together.
            </p>
          </div>
          <div className="mt-auto flex justify-center bg-raised px-6 py-10">
            <ModeSwitchFragment />
          </div>
        </article>
        <article className="panel flex flex-col overflow-hidden">
          <div className="p-7">
            <h3 className="text-card-heading text-ink">Nothing moves without your tap</h3>
            <p className="mt-2 text-base text-muted-ink">
              Every trade shows a read-back on the lens first: what, how much, where. Tap to send, double-tap
              to cancel.
            </p>
          </div>
          <div className="mt-auto px-6 py-8 [background:var(--soba-stage)]">
            <ReadBackFragment />
          </div>
        </article>
      </div>
    </section>
  )
}

/** What Sōba shows before saving an exchange key: the exchange's own answer. */
function KeyReceipt() {
  const rows = [
    { label: 'Read balances and positions', ok: true },
    { label: 'Place and close orders', ok: true },
    { label: 'Withdraw', ok: false },
    { label: 'Transfer between accounts', ok: false },
  ]
  return (
    <div className="w-full max-w-[380px] rounded-[16px] bg-surface p-5 shadow-[0_1px_2px_rgb(0_0_0/0.06),0_8px_24px_-12px_rgb(0_0_0/0.18)]">
      <div className="flex items-center gap-3">
        <Image src={VENUE_LOGOS.bybit} alt="" className="size-8 rounded-[8px]" width={32} height={32} />
        <div>
          <p className="text-[15px] font-semibold text-ink">Bybit checked this key</p>
          <p className="text-[13px] text-muted-ink">Locked to Sōba’s server address</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-2.5">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2.5 text-[14px]">
            <span
              className={`flex size-5 items-center justify-center rounded-full ${row.ok ? 'bg-up-soft text-up' : 'bg-down-soft text-down'}`}
            >
              {row.ok ? <Check className="size-3" aria-hidden /> : <X className="size-3" aria-hidden />}
            </span>
            <span className={row.ok ? 'text-ink' : 'text-muted-ink'}>{row.label}</span>
            <span className="sr-only">{row.ok ? 'allowed' : 'not allowed'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The real switch from the app header (it switches here too, for the feel of it). */
function ModeSwitchFragment() {
  const [mode, setMode] = useState('live')
  return (
    <div className="flex flex-col items-center gap-3">
      <SegmentedControl
        label="Live or Practice"
        size="lg"
        options={[
          { value: 'live', label: 'Live' },
          { value: 'test', label: 'Practice' },
        ]}
        value={mode}
        onChange={setMode}
      />
      <p className="text-[13px] text-muted-ink">
        {mode === 'live' ? 'Your real accounts' : 'Each app’s practice account: practice money, no risk'}
      </p>
    </div>
  )
}

/** The read-back the glasses show for closing a quarter of the demo's riskiest holding, in dollars. */
function ReadBackFragment() {
  const view = useLiveReadBack()
  return (
    <div className="w-full">
      <Lens view={view} empty={['Loading…']} />
    </div>
  )
}
