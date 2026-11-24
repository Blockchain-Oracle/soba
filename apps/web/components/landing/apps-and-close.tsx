'use client'

import { VENUE_ORDER, VENUES } from '@soba/core'
import { motion } from 'motion/react'
import Image from 'next/image'
import Link from 'next/link'
import { Chapter } from '@/components/landing/chapters'
import { ConnectBeams } from '@/components/landing/connect-beams'
import { pillClasses } from '@/components/ui/command-button'
import { CONNECTABLE, TRACK_LABEL, VENUE_LOGOS } from '@/lib/venues'

export function Apps() {
  return (
    <div id="apps" className="scroll-mt-20">
      <Chapter
        number="04"
        label="Connect"
        title="Connect only what you use."
        explanation="Nine apps across crypto and markets. Each one in Live, or in its own practice account."
      >
        <ConnectBeams />
        <div className="grid grid-cols-1 divide-y divide-edge border border-edge">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 px-4 py-3 max-md:hidden md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto]">
            <span className="eyebrow">App</span>
            <span className="eyebrow">Track</span>
            <span className="eyebrow">Test mode</span>
            <span className="eyebrow">Status</span>
          </div>
          {VENUE_ORDER.map((id, index) => {
            const venue = VENUES[id]
            const logo = VENUE_LOGOS[id]
            const ready = CONNECTABLE.includes(id)
            return (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-10% 0px' }}
                transition={{ delay: index * 0.05, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                key={id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {logo ? (
                    <Image
                      src={logo}
                      alt=""
                      width={32}
                      height={32}
                      className="size-8 shrink-0 rounded-[7px]"
                    />
                  ) : (
                    <span className="size-8 shrink-0 bg-band" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[17px] text-headline">{venue.name}</p>
                    <p className="truncate text-[14px] text-caption">{venue.blurb}</p>
                  </div>
                </div>
                <p className="text-[15px] text-caption max-md:hidden">{TRACK_LABEL[venue.track]}</p>
                <p className="text-[15px] text-caption max-md:hidden">
                  {venue.test.available ? venue.test.label : 'Live, read-only'}
                </p>
                <span
                  className={
                    ready
                      ? 'eyebrow flex items-center gap-2 text-headline'
                      : 'eyebrow flex items-center gap-2'
                  }
                >
                  <span
                    className={ready ? 'size-1.5 rounded-full bg-status' : 'size-1.5 rounded-full bg-outline'}
                  />
                  {ready ? 'Ready' : 'Soon'}
                </span>
              </motion.div>
            )
          })}
        </div>
      </Chapter>
    </div>
  )
}

/** Ambient order-flow vocabulary for the closing scene (decorative, low contrast). */
const FLOW = [
  'HYPERLIQUID TESTNET  CLOSE 50%  ETH LONG 5X   FILLED 1.2 @ 3,113.6',
  'BYBIT DEMO           SET STOP   SOL SHORT 10X TRIGGER 192.17 MARK',
  'BINANCE DEMO         CLOSE 25%  BTC LONG 3X   FILLED 0.004 @ 61,301',
  'OKX DEMO             ADD $25    ETH LONG ISO  MARGIN 125.00',
  'COINBASE LIVE        PORTFOLIO  READ-ONLY     $12,408.22 TOTAL',
  'HYPERLIQUID TESTNET  CLEAR STOP HYPE LONG 4X  CANCELLED',
]

export function Closing() {
  return (
    <section className="force-dark relative overflow-hidden border-b border-edge bg-[var(--soba-closing)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
        <motion.div
          className="flex flex-col gap-1 px-5 pt-10 font-mono text-[12px] leading-[1.7] whitespace-pre text-headline/[0.07] md:text-[13px]"
          animate={{ y: ['0%', '-30%'] }}
          transition={{ duration: 40, repeat: Number.POSITIVE_INFINITY, ease: 'linear' }}
        >
          {Array.from({ length: 60 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static decorative rows
            <span key={i} className={i % 9 === 3 || i % 13 === 7 ? 'bg-command/[0.08] text-phosphor/20' : ''}>
              {`${FLOW[i % FLOW.length]}      ${FLOW[(i + 2) % FLOW.length]}      ${FLOW[(i + 4) % FLOW.length]}`}
            </span>
          ))}
        </motion.div>
        <div className="absolute inset-0 bg-gradient-to-b from-[var(--soba-closing)]/30 via-[var(--soba-closing)]/50 to-[var(--soba-closing)]" />
      </div>
      <div className="relative mx-auto flex min-h-[560px] max-w-[1856px] flex-col justify-between gap-16 px-5 py-20 md:min-h-[708px] md:px-8">
        <h2 className="display max-w-[980px] text-[44px] sm:text-[72px] sm:leading-none">
          Trade with your eyes up.
        </h2>
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <p className="max-w-[520px] text-[24px] leading-[1.25] tracking-[-0.04em] text-body sm:text-[32px]">
            Link your glasses in a minute. Connect one app, or all nine.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/link" className={pillClasses('primary')}>
              Link your glasses
            </Link>
            <Link href="/app/connections" className={pillClasses('secondary')}>
              Connect an app
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
