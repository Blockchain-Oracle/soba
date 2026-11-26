'use client'

import { motion } from 'motion/react'
import { type ButtonHTMLAttributes, type PointerEvent, type Ref, useCallback, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Shiny Button, from 21st.dev (@scrollxui): a 1px gradient border whose light
 * turns to follow the pointer. Zentra's iridescent "Ask AI" pill. Adapted: the
 * gradient runs Sōba's orb colours, the face is the surface token, the shape
 * comes from the caller (Ask Sōba is a full-width pill or a square icon).
 */
const FROM = 'var(--soba-orb-3)'
const TO = 'var(--soba-orb-1)'
const OPACITY = 0.85
const REST_ANGLE = 200
const INHERIT = { borderRadius: 'inherit' } as const

export function ShinyButton({
  className,
  children,
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  const [hovered, setHovered] = useState(false)
  const [angle, setAngle] = useState(REST_ANGLE)

  const onPointerMove = useCallback((e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return
    const rect = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - rect.left - rect.width / 2
    const dy = e.clientY - rect.top - rect.height / 2
    setAngle((Math.atan2(dy, dx) * 180) / Math.PI)
  }, [])

  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        'relative isolate inline-flex items-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50',
        'shadow-[var(--soba-glow-shadow)] ring-1 ring-rule ring-inset',
        className,
      )}
      onPointerEnter={() => setHovered(true)}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        setHovered(false)
        setAngle(REST_ANGLE)
      }}
      {...props}
    >
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          ...INHERIT,
          background: `linear-gradient(${angle}deg, ${FROM}, ${TO} 30%, transparent 80%)`,
        }}
        animate={{ opacity: OPACITY }}
        transition={{ type: 'spring', stiffness: 150, damping: 20, mass: 0.5 }}
      />
      <span aria-hidden className="absolute inset-px -z-10 bg-surface" style={INHERIT} />
      <span
        aria-hidden
        style={INHERIT}
        className={cn(
          'absolute inset-px -z-10 bg-control/70 transition-opacity duration-300',
          hovered ? 'opacity-100' : 'opacity-0',
        )}
      />
      {children}
    </button>
  )
}
