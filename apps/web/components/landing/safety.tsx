'use client'

import { ArrowRight } from 'lucide-react'
import { motion, type Variants } from 'motion/react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/** What exchanges report about a key, exactly the facts Sōba checks before saving one. */
const KEY_READOUTS = [
  { title: 'BYBIT · DEMO', lines: ['READ-WRITE ✓', 'ORDERS ✓ POSITIONS ✓', 'WALLET ✗ WITHDRAW ✗'] },
  { title: 'HYPERLIQUID · AGENT', lines: ['TRADE ✓', 'WITHDRAW: NOT POSSIBLE', 'EXPIRES IN 180 DAYS'] },
  { title: 'BINANCE · LIVE', lines: ['FUTURES ✓', 'WITHDRAWALS ✗', 'IP-LOCKED ✓'] },
  { title: 'OKX · DEMO', lines: ['READ ✓ TRADE ✓', 'WITHDRAW ✗', 'TRANSFER ✗'] },
  { title: 'COINBASE · LIVE', lines: ['VIEW ✓', 'TRADE ✗', 'TRANSFER ✗'] },
]

/** A terminal line typing itself out, left to right. */
function typed(delay: number): Variants {
  return {
    hidden: { clipPath: 'inset(0 100% 0 0)' },
    typed: { clipPath: 'inset(0 0% 0 0)', transition: { duration: 0.9, delay, ease: 'linear' } },
  }
}

/** Neon's dot-matrix symbol: a 7×7 grid of dots whose radii trace a shape. */
function DotMark({ shape }: { shape: 'wedge' | 'ring' | 'burst' }) {
  const dots: { x: number; y: number; r: number }[] = []
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 7; col++) {
      const dx = col - 3
      const dy = row - 3
      const d = Math.hypot(dx, dy)
      const r =
        shape === 'wedge'
          ? Math.max(0.4, 2.6 - ((col + row) / 12) * 2.4)
          : shape === 'ring'
            ? Math.max(0.4, 2.5 - Math.abs(d - 2.6) * 1.6)
            : Math.max(0.4, 2.6 - d * 0.55)
      // Rounded: Safari and Node disagree in the last digits of Math results,
      // which would make the server's markup differ from the browser's.
      dots.push({ x: 4 + col * 8, y: 4 + row * 8, r: Math.round(r * 1000) / 1000 })
    }
  }
  return (
    <svg viewBox="0 0 56 56" aria-hidden className="size-14">
      {dots.map((dot) => (
        <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r={dot.r} fill="currentColor" />
      ))}
    </svg>
  )
}

function Module({
  label,
  title,
  items,
  dark,
}: {
  label: string
  title: string
  items: string[]
  dark?: boolean
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 border p-5',
        dark ? 'border-ink bg-ink text-paper' : 'border-ink/40 bg-tile',
      )}
    >
      <p className={cn('font-mono text-[11px] uppercase', dark ? 'text-paper/60' : 'text-ink/60')}>{label}</p>
      <p className="text-[22px] tracking-[-0.03em]">{title}</p>
      <ul className={cn('flex flex-col gap-1.5 text-[15px]', dark ? 'text-paper/80' : 'text-ink/75')}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

/** A connector between modules with a dot travelling along it, looping: an order on its way. */
function Travel({ label, delay }: { label: string; delay: number }) {
  return (
    <div className="flex items-center justify-center gap-2 font-mono text-[11px] uppercase text-ink/60 md:flex-col">
      <span className="max-md:hidden">{label}</span>
      <div className="relative h-10 w-px bg-ink/25 md:h-px md:w-16">
        <motion.span
          aria-hidden
          className="absolute size-2 rounded-full bg-[#148a5e] shadow-[0_0_10px_#34d59a] max-md:left-1/2 max-md:-translate-x-1/2 md:top-1/2 md:-translate-y-1/2"
          animate={{ left: ['0%', '100%'], top: ['0%', '100%'], opacity: [0, 1, 1, 0] }}
          transition={{
            duration: 1.1,
            delay,
            repeat: Number.POSITIVE_INFINITY,
            repeatDelay: 1.1,
            ease: 'easeInOut',
          }}
        />
      </div>
      <ArrowRight aria-hidden className="size-4 max-md:rotate-90" />
    </div>
  )
}

export function Safety() {
  return (
    <div id="safety" className="scroll-mt-20">
      {/* Terminal proof theatre */}
      <section className="relative overflow-hidden border-b border-edge">
        <div className="mx-auto grid max-w-[1856px] gap-12 px-5 py-20 md:px-8 md:py-32 lg:grid-cols-[352px_minmax(0,1fr)]">
          <div className="flex items-end gap-4 lg:flex-col lg:items-start lg:justify-between">
            <p className="eyebrow">Safety</p>
            <p className="chapter-number" aria-hidden>
              03
            </p>
          </div>
          <div className="flex flex-col gap-14">
            <div className="flex flex-col gap-5">
              {/* The heading watches the viewport, not the lines: a line clipped to
                  nothing has no visible area, so it would never count as in view. */}
              <motion.h2
                className="text-[28px] leading-[1.6] sm:text-[44px] sm:leading-[1.55]"
                initial="hidden"
                whileInView="typed"
                viewport={{ once: true, margin: '-15% 0px' }}
              >
                <motion.span className="terminal-line" variants={typed(0)}>
                  Trade-only keys.
                </motion.span>
                <br />
                <motion.span className="terminal-line" variants={typed(0.95)}>
                  Never withdraws.
                </motion.span>
              </motion.h2>
              <p className="max-w-[640px] font-mono text-[14px] uppercase leading-[1.5] text-phosphor sm:text-[18px]">
                Sōba asks the exchange what each key can do, then decides. Keys that can move money are
                refused before they are saved.
              </p>
            </div>

            {/* Phone: a tidy two-column pile, then the "0" panel underneath.
                Wider screens: readouts scattered like receipts, the panel on top. */}
            <div className="relative flex flex-col gap-6 md:block md:min-h-[460px]">
              <ul
                aria-label="What exchanges report about a key"
                className="grid grid-cols-2 gap-2 md:absolute md:inset-0 md:block"
              >
                {KEY_READOUTS.map((key, i) => (
                  <motion.li
                    initial={{ opacity: 0, y: -40, rotate: -3 }}
                    whileInView={{ opacity: 1, y: 0, rotate: 0 }}
                    viewport={{ once: true, margin: '-10% 0px' }}
                    transition={{ delay: 0.15 * i, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    key={key.title}
                    className={cn(
                      'min-w-0 border border-edge bg-panel font-mono text-[11px] leading-[1.6] text-caption md:absolute md:top-[var(--t)] md:left-[var(--l)] md:w-[260px]',
                      i === KEY_READOUTS.length - 1 && 'max-md:col-span-2',
                    )}
                    style={
                      {
                        '--l': `${4 + i * 15}%`,
                        '--t': `${8 + (i % 3) * 22 + i * 4}%`,
                        zIndex: i,
                      } as CSSProperties
                    }
                  >
                    <p className="border-b border-edge bg-band px-3 py-1.5 text-body">{key.title}</p>
                    <div className="px-3 py-2.5">
                      {key.lines.map((line) => (
                        <p
                          key={line}
                          className={cn(line.includes('✗') || line.includes('NOT') ? 'text-phosphor' : '')}
                        >
                          {line}
                        </p>
                      ))}
                    </div>
                  </motion.li>
                ))}
              </ul>
              <motion.div
                className="relative z-20 w-full border border-edge bg-canvas p-6 sm:p-8 md:absolute md:right-0 md:bottom-0 md:max-w-[380px]"
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-10% 0px' }}
                transition={{ delay: 0.9, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              >
                <p className="text-[64px] leading-none tracking-[-0.02em] text-headline sm:text-[80px]">0</p>
                <p className="mt-4 text-[15px] text-body">
                  Keys with withdrawal rights that Sōba will store. Each key is checked with the exchange
                  first, and refused if it can move money.
                </p>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* Mint paper thesis */}
      <section className="bg-paper text-ink">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-16 px-5 py-20 md:px-8 md:py-32">
          <h2 className="max-w-[980px] text-[34px] leading-[1.15] tracking-[-0.04em] sm:text-[52px]">
            Your keys can <span className="marker">trade</span>. They can{' '}
            <span className="marker">never withdraw</span>, and they are destroyed the moment you disconnect.
          </h2>

          <div className="flex flex-col gap-3 border-t border-ink/20 pt-10">
            <p className="font-mono text-[11px] uppercase text-ink/60">How an order travels</p>
            <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
              <Module
                label="Your glasses"
                title="Tap, then confirm"
                items={['Preset sizes only', 'Read-back before sending']}
              />
              <Travel label="tap" delay={0} />
              <Module
                dark
                label="Sōba"
                title="Checks, then signs"
                items={['Re-checks the preset', 'Trade-only key, encrypted', 'Locked to one server IP']}
              />
              <Travel label="reduce-only" delay={1.1} />
              <Module
                label="The exchange"
                title="Fills, then answers"
                items={['Its own receipt', 'Shown on your lens']}
              />
            </div>
          </div>

          <ul className="grid gap-4 md:grid-cols-3">
            {[
              {
                shape: 'wedge' as const,
                title: 'Trade-only keys',
                body: 'Exchange keys can read and trade. Withdraw and transfer permissions are refused on sight.',
              },
              {
                shape: 'ring' as const,
                title: 'Approve once, never withdraw',
                body: 'On Hyperliquid you approve a trading agent in your own wallet. It can’t move funds and expires in 180 days.',
              },
              {
                shape: 'burst' as const,
                title: 'Every order needs your tap',
                body: 'Sōba never trades on its own. Each order is a preset you picked and confirmed on the lens.',
              },
            ].map((tile) => (
              <li key={tile.title} className="flex min-h-[300px] flex-col justify-between bg-tile p-8">
                <motion.div
                  animate={{ opacity: [0.55, 1, 0.55] }}
                  transition={{ duration: 3, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
                >
                  <DotMark shape={tile.shape} />
                </motion.div>
                <div className="flex flex-col gap-3">
                  <p className="text-[24px] leading-[1.25] tracking-[-0.02em]">{tile.title}</p>
                  <p className="text-[15px] text-ink/70">{tile.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  )
}
