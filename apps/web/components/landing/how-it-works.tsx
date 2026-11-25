'use client'

import { cardView } from '@soba/glass-format'
import { Check, X } from 'lucide-react'
import Image from 'next/image'
import { Lens } from '@/components/lens/lens'
import { VENUE_LOGOS } from '@/lib/venues'
import { useDemoFeed } from './demo-feed'

/**
 * Three process cards (Kraken recipe): a short title and line on top, and an
 * enlarged piece of the real interface below, cropped by the card.
 */
export function HowItWorks() {
  return (
    <section
      id="how"
      aria-labelledby="how-title"
      className="mx-auto max-w-[1284px] scroll-mt-24 px-4 pt-24 sm:pt-28"
    >
      <h2 id="how-title" className="text-heading mx-auto max-w-[828px] text-center text-headline">
        Set it up once, then just glance
      </h2>
      <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
        <Step
          title="Connect your apps"
          body="Approve a trade-only key once. Sōba checks what it can do before saving it."
        >
          <ConnectFragment />
        </Step>
        <Step
          title="Link your glasses"
          body="Your glasses show a code. Type it on the website, and they’re yours."
        >
          <CodeFragment />
        </Step>
        <Step
          title="Glance, then tap"
          body="Swipe through what matters. Tap, check the read-back, tap again."
        >
          <GlanceFragment />
        </Step>
      </div>
    </section>
  )
}

function Step({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <article className="panel flex flex-col overflow-hidden">
      <div className="px-6 pt-6 sm:px-7 sm:pt-7">
        <h3 className="text-step text-headline">{title}</h3>
        <p className="mt-2 text-base text-caption">{body}</p>
      </div>
      <div className="mt-6 flex flex-1 items-end">{children}</div>
    </article>
  )
}

/** A key the exchange itself described, as Sōba shows it before saving. */
function ConnectFragment() {
  const apps = [
    { id: 'hyperliquid', name: 'Hyperliquid', state: 'Trade only' },
    { id: 'bybit', name: 'Bybit', state: 'Trade only' },
    { id: 'polymarket', name: 'Polymarket', state: 'Read-only' },
  ] as const
  return (
    <div className="w-full px-6 pb-6 sm:px-7 sm:pb-7">
      <ul className="flex flex-col gap-2">
        {apps.map((app) => (
          <li key={app.id} className="flex items-center gap-3 rounded-[12px] bg-raised px-3 py-2.5">
            <Image src={VENUE_LOGOS[app.id]} alt="" className="size-7 rounded-[8px]" width={28} height={28} />
            <span className="flex-1 text-[15px] font-medium text-headline">{app.name}</span>
            <span className="rounded-[8px] bg-soft px-2 py-0.5 text-[12px] font-medium text-command">
              {app.state}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 rounded-[12px] border border-edge p-3 text-[13px]">
        <p className="text-caption">Bybit says this key can:</p>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          <span className="flex items-center gap-1 text-headline">
            <Check className="size-3.5 text-up" aria-hidden /> Read
          </span>
          <span className="flex items-center gap-1 text-headline">
            <Check className="size-3.5 text-up" aria-hidden /> Trade
          </span>
          <span className="flex items-center gap-1 text-caption line-through decoration-down/60">
            <X className="size-3.5 text-down" aria-hidden />
            <span className="sr-only">Cannot </span>Withdraw
          </span>
        </p>
      </div>
    </div>
  )
}

/** The pairing code, as typed on the website, landing on the glasses. */
function CodeFragment() {
  const code = 'XGFTNAE5'
  return (
    <div className="w-full px-6 pb-6 sm:px-7 sm:pb-7">
      <div
        aria-hidden
        className="force-dark rounded-[14px] px-4 py-3 font-mono text-[15px] text-lens [background:var(--soba-stage)]"
      >
        <span className="text-lens/60">Link at usesoba.xyz</span>
        <br />
        code {code.slice(0, 4)} {code.slice(4)}
      </div>
      <p className="sr-only">{`The glasses show: link at usesoba.xyz, code ${code}`}</p>
      <div aria-hidden className="mt-3 flex justify-between gap-1.5">
        {code.split('').map((ch, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions in a code
            key={i}
            className={`num flex h-11 flex-1 items-center justify-center rounded-[10px] bg-raised font-mono text-[17px] font-semibold text-headline ${i === 3 ? 'mr-2' : ''}`}
          >
            {ch}
          </span>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[13px] font-medium text-command">
        <Check className="size-4" aria-hidden /> Linked to your account
      </p>
    </div>
  )
}

/** A live position card from the demo deck, exactly as the glasses draw it. */
function GlanceFragment() {
  const { cards } = useDemoFeed()
  const index = cards.findIndex((c) => c.kind === 'position')
  const card = cards[index]
  const view = card
    ? cardView(card, { now: card.asOf ?? 0, connected: true }, `${index + 1}/${cards.length}`)
    : null
  return (
    <div className="w-full px-6 pb-6 sm:px-7 sm:pb-7">
      <Lens view={view} empty={['Loading the live demo…']} />
    </div>
  )
}
