'use client'

import { motion } from 'motion/react'
import { type RefObject, useEffect, useId, useState } from 'react'

/**
 * A thin beam of the lens's green running from a venue's mark into the lens:
 * that venue's data arriving on the glasses (plan R5.7, "Logo arrival").
 * Adapted from Magic UI's Animated Beam (MIT, magicui.design, via 21st.dev
 * dillionverma/animated-beam): a quadratic path between two elements, a
 * faint track, and a gradient that travels along it. Changed for the story:
 * the path is measured once the arriving chip has settled (it slides in) and
 * again on resize, and it uses motion/react and the lens's own colour.
 */
export function LogoBeam({
  container,
  from,
  to,
  delay = 0,
  duration = 2.2,
  curvature = 60,
}: {
  container: RefObject<HTMLElement | null>
  from: RefObject<HTMLElement | null>
  to: RefObject<HTMLElement | null>
  /** Seconds before the first run (the chip's own entrance). */
  delay?: number
  duration?: number
  /** How far the path bows upward, in pixels. */
  curvature?: number
}) {
  const id = useId()
  const [path, setPath] = useState<{ d: string; w: number; h: number } | null>(null)

  useEffect(() => {
    const measure = () => {
      const box = container.current?.getBoundingClientRect()
      const a = from.current?.getBoundingClientRect()
      const b = to.current?.getBoundingClientRect()
      if (!box || !a || !b) return
      // From the chip's left edge (the mark) to the target's centre.
      const x1 = a.left - box.left + 18
      const y1 = a.top - box.top + a.height / 2
      const x2 = b.left - box.left + b.width / 2
      const y2 = b.top - box.top + b.height / 2
      const d = `M ${x1},${y1} Q ${(x1 + x2) / 2},${Math.min(y1, y2) - curvature} ${x2},${y2}`
      setPath({ d, w: box.width, h: box.height })
    }
    // The chip slides in over about half a second: measure where it lands.
    const settle = setTimeout(measure, delay * 1000 + 650)
    const observer = new ResizeObserver(measure)
    if (container.current) observer.observe(container.current)
    return () => {
      clearTimeout(settle)
      observer.disconnect()
    }
  }, [container, from, to, delay, curvature])

  if (!path) return null
  return (
    <svg
      aria-hidden
      fill="none"
      width={path.w}
      height={path.h}
      viewBox={`0 0 ${path.w} ${path.h}`}
      className="pointer-events-none absolute top-0 left-0 transform-gpu"
    >
      <path
        d={path.d}
        stroke="var(--color-lens, #7dffb4)"
        strokeWidth={1.5}
        strokeOpacity={0.12}
        strokeLinecap="round"
      />
      <path d={path.d} stroke={`url(#${id})`} strokeWidth={1.5} strokeLinecap="round" />
      <defs>
        <motion.linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          // The light rises: the marks sit low, the lens above them.
          initial={{ x1: '0%', x2: '0%', y1: '110%', y2: '120%' }}
          animate={{ x1: ['0%', '0%'], x2: ['0%', '0%'], y1: ['110%', '-20%'], y2: ['120%', '-10%'] }}
          transition={{
            delay: delay + 0.6,
            duration,
            ease: [0.16, 1, 0.3, 1],
            repeat: Infinity,
            repeatDelay: 2.8,
          }}
        >
          <stop stopColor="#7dffb4" stopOpacity="0" />
          <stop offset="40%" stopColor="#7dffb4" />
          <stop offset="100%" stopColor="#7dffb4" stopOpacity="0" />
        </motion.linearGradient>
      </defs>
    </svg>
  )
}
