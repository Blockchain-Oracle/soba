'use client'

import { motion } from 'motion/react'
import Image from 'next/image'
import { useRef } from 'react'
import { LogoMark } from '@/components/brand/logo'
import { AnimatedBeam, BeamNode } from '@/components/ui/animated-beam-integration'

const LEFT = [
  { name: 'Hyperliquid', src: '/logos/hyperliquid.png' },
  { name: 'Binance', src: '/logos/binance.svg' },
  { name: 'Bybit', src: '/logos/bybit.jpg' },
  { name: 'OKX', src: '/logos/okx.png' },
  { name: 'Coinbase', src: '/logos/coinbase.svg' },
]
const RIGHT = [
  { name: 'Polymarket', src: '/logos/polymarket.png' },
  { name: 'Gram Wallet', src: '/logos/gram.png' },
  { name: 'Trust Wallet', src: '/logos/trust.svg' },
  { name: 'Interactive Brokers', src: '/logos/ibkr.png' },
  { name: 'Telegram calls', src: '/logos/telegram.svg' },
]

/**
 * Every app you connect flows into one line on your lens: venue logos on both
 * sides, phosphor beams travelling into Sōba in the middle.
 */
export function ConnectBeams() {
  const container = useRef<HTMLDivElement>(null)
  const center = useRef<HTMLDivElement>(null)
  const l0 = useRef<HTMLDivElement>(null)
  const l1 = useRef<HTMLDivElement>(null)
  const l2 = useRef<HTMLDivElement>(null)
  const l3 = useRef<HTMLDivElement>(null)
  const l4 = useRef<HTMLDivElement>(null)
  const r0 = useRef<HTMLDivElement>(null)
  const r1 = useRef<HTMLDivElement>(null)
  const r2 = useRef<HTMLDivElement>(null)
  const r3 = useRef<HTMLDivElement>(null)
  const r4 = useRef<HTMLDivElement>(null)
  const left = [l0, l1, l2, l3, l4]
  const right = [r0, r1, r2, r3, r4]

  const node = (item: { name: string; src: string }, i: number, side: 'l' | 'r') => (
    <motion.div
      key={item.name}
      className="flex items-center gap-3 data-[side=l]:flex-row-reverse"
      data-side={side}
      initial={{ opacity: 0, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '-15% 0px' }}
      transition={{ delay: 0.08 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <BeamNode
        ref={side === 'l' ? left[i] : right[i]}
        aria-label={item.name}
        className="size-12 rounded-[12px] border-edge bg-panel p-2 sm:size-14"
      >
        <Image src={item.src} alt="" width={36} height={36} className="size-full rounded-[7px]" />
      </BeamNode>
      <span className="text-[14px] text-caption max-md:hidden">{item.name}</span>
    </motion.div>
  )

  return (
    <div
      ref={container}
      className="relative flex h-[440px] w-full items-center justify-between overflow-hidden border border-edge bg-panel/40 px-4 sm:h-[480px] sm:px-10"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(52,213,154,0.10),transparent_60%)]"
      />
      <div className="z-10 flex flex-col items-end gap-5 sm:gap-6">
        {LEFT.map((item, i) => node(item, i, 'l'))}
      </div>

      <motion.div
        className="z-10 flex flex-col items-center gap-3"
        initial={{ opacity: 0, filter: 'blur(8px)' }}
        whileInView={{ opacity: 1, filter: 'blur(0px)' }}
        viewport={{ once: true, margin: '-15% 0px' }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <BeamNode
          ref={center}
          aria-label="Sōba"
          className="size-20 rounded-[18px] border-command/40 bg-canvas p-4 shadow-[0_0_60px_-10px_var(--soba-command)] ring-8 ring-command/5 sm:size-24"
        >
          <LogoMark className="h-auto w-full text-headline" />
        </BeamNode>
        <span className="eyebrow text-phosphor">One line on your lens</span>
      </motion.div>

      <div className="z-10 flex flex-col gap-5 sm:gap-6">{RIGHT.map((item, i) => node(item, i, 'r'))}</div>

      {left.map((ref, i) => (
        <AnimatedBeam
          key={`l${LEFT[i]!.name}`}
          containerRef={container}
          fromRef={ref}
          toRef={center}
          curvature={(2 - i) * 32}
          duration={2.6 + i * 0.35}
          delay={i * 0.4}
          pathColor="var(--soba-phosphor)"
          pathOpacity={0.12}
          gradientStartColor="#34d59a"
          gradientStopColor="#7dffb4"
        />
      ))}
      {right.map((ref, i) => (
        <AnimatedBeam
          key={`r${RIGHT[i]!.name}`}
          containerRef={container}
          fromRef={ref}
          toRef={center}
          curvature={(2 - i) * 32}
          duration={2.8 + i * 0.3}
          delay={0.2 + i * 0.4}
          pathColor="var(--soba-phosphor)"
          pathOpacity={0.12}
          gradientStartColor="#34d59a"
          gradientStopColor="#7dffb4"
        />
      ))}
    </div>
  )
}
