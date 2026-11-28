'use client'

import { motion } from 'motion/react'
import Image from 'next/image'

/** Where each part is on the still, as a share of its width and height. */
const PARTS = [
  {
    at: { x: 0.63, y: 0.43 },
    label: 'The display',
    words: '576 × 288 green light in each lens. Sōba lives on the right.',
  },
  {
    at: { x: 0.9, y: 0.43 },
    label: 'The temple pad',
    words: 'Swipe to move, tap to open or send, double-tap to go back.',
  },
  {
    at: { x: 0.52, y: 0.31 },
    label: 'The microphones',
    words: 'Hold the pad and say it: “close half my ETH”.',
  },
]

/**
 * The hardware: the pair itself, a numbered dot on each part
 * Sōba uses, and what each one does under it. Built for Even Realities G2.
 */
export function Hardware() {
  return (
    <section
      data-theme="dark"
      id="glasses"
      aria-labelledby="hardware-title"
      className="stage scroll-mt-24 overflow-hidden px-5 py-20 md:px-10 md:py-28"
    >
      <div className="mx-auto max-w-[1180px]">
        <h2 id="hardware-title" className="text-heading-lg max-w-[640px] text-on-stage">
          Built for Even Realities G2
        </h2>
        <div className="relative mx-auto mt-10 max-w-[980px]">
          <Image
            src="/glasses/pair-still.webp"
            alt="The G2-style pair from the front, three-quarter."
            width={2000}
            height={937}
            className="h-auto w-full"
          />
          {PARTS.map((p, i) => (
            <motion.span
              key={p.label}
              aria-hidden
              initial={{ opacity: 0, scale: 0.6 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ delay: 0.2 + i * 0.2, duration: 0.4 }}
              className="absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-lens text-[10px] font-semibold text-[#06140c] shadow-[0_0_14px_rgba(125,255,180,0.7)] md:size-7 md:text-xs"
              style={{ left: `${p.at.x * 100}%`, top: `${p.at.y * 100}%` }}
            >
              {i + 1}
            </motion.span>
          ))}
        </div>
        <ol className="mx-auto mt-8 grid max-w-[980px] gap-6 md:grid-cols-3">
          {PARTS.map((p, i) => (
            <li key={p.label} className="flex gap-3">
              <span
                aria-hidden
                className="grid size-6 shrink-0 place-items-center rounded-full border border-lens/50 text-xs text-lens"
              >
                {i + 1}
              </span>
              <div>
                <p className="font-medium text-on-stage">{p.label}</p>
                <p className="mt-0.5 text-sm text-on-stage-dim">{p.words}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
