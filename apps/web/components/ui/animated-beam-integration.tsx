'use client'

/**
 * Animated Beam by @abushaidislam7 (21st.dev): the beam core and node, kept as
 * published; the demo layout and its brand icons are removed (Sōba builds its
 * own scene with real venue logos). motion/react instead of framer-motion.
 */

import { motion } from 'motion/react'
import type React from 'react'
import { forwardRef, useCallback, useEffect, useId, useState } from 'react'
import { cn } from '@/lib/utils'

/* -------------------------------------------------------------------------- */
/*                            ANIMATED BEAM CORE                              */
/* -------------------------------------------------------------------------- */

export interface AnimatedBeamProps {
  className?: string
  containerRef: React.RefObject<HTMLElement | null>
  fromRef: React.RefObject<HTMLElement | null>
  toRef: React.RefObject<HTMLElement | null>
  curvature?: number
  reverse?: boolean
  pathColor?: string
  pathWidth?: number
  pathOpacity?: number
  gradientStartColor?: string
  gradientStopColor?: string
  delay?: number
  duration?: number
  startXOffset?: number
  startYOffset?: number
  endXOffset?: number
  endYOffset?: number
}

export function AnimatedBeam({
  className,
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  reverse = false,
  duration = 2.5,
  delay = 0,
  pathColor = 'currentColor',
  pathWidth = 1.5,
  pathOpacity = 0.08,
  gradientStartColor = '#3b82f6',
  gradientStopColor = '#8b5cf6',
  startXOffset = 0,
  startYOffset = 0,
  endXOffset = 0,
  endYOffset = 0,
}: AnimatedBeamProps) {
  const id = useId()
  const [pathD, setPathD] = useState('')
  const [svgDimensions, setSvgDimensions] = useState({ width: 0, height: 0 })
  const [gradientCoords, setGradientCoords] = useState({
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '0%',
  })

  const updatePath = useCallback(() => {
    if (containerRef.current && fromRef.current && toRef.current) {
      const containerRect = containerRef.current.getBoundingClientRect()
      const rectA = fromRef.current.getBoundingClientRect()
      const rectB = toRef.current.getBoundingClientRect()

      setSvgDimensions({
        width: containerRect.width,
        height: containerRect.height,
      })

      const startX = rectA.left - containerRect.left + rectA.width / 2 + startXOffset
      const startY = rectA.top - containerRect.top + rectA.height / 2 + startYOffset
      const endX = rectB.left - containerRect.left + rectB.width / 2 + endXOffset
      const endY = rectB.top - containerRect.top + rectB.height / 2 + endYOffset

      const controlX = (startX + endX) / 2
      const controlY = (startY + endY) / 2 - curvature
      const d = `M ${startX},${startY} Q ${controlX},${controlY} ${endX},${endY}`
      setPathD(d)

      setGradientCoords({
        x1: `${startX}px`,
        y1: `${startY}px`,
        x2: `${endX}px`,
        y2: `${endY}px`,
      })
    }
  }, [containerRef, fromRef, toRef, curvature, startXOffset, startYOffset, endXOffset, endYOffset])

  useEffect(() => {
    updatePath()
    const resizeObserver = new ResizeObserver(() => updatePath())
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current)
    }
    window.addEventListener('resize', updatePath)
    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('resize', updatePath)
    }
  }, [updatePath, containerRef])

  return (
    <svg
      aria-hidden="true"
      fill="none"
      width={svgDimensions.width}
      height={svgDimensions.height}
      xmlns="http://www.w3.org/2000/svg"
      className={cn('pointer-events-none absolute inset-0 z-0', className)}
      viewBox={`0 0 ${svgDimensions.width} ${svgDimensions.height}`}
    >
      <defs>
        <linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          x1={gradientCoords.x1}
          y1={gradientCoords.y1}
          x2={gradientCoords.x2}
          y2={gradientCoords.y2}
        >
          <stop offset="0%" stopColor={gradientStartColor} stopOpacity="0" />
          <stop offset="25%" stopColor={gradientStartColor} stopOpacity="0.8" />
          <stop offset="60%" stopColor={gradientStopColor} stopOpacity="1" />
          <stop offset="100%" stopColor={gradientStopColor} stopOpacity="0" />
        </linearGradient>

        <filter id={`glow-${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Static Subdued Baseline Path */}
      <path
        d={pathD}
        stroke={pathColor}
        strokeWidth={pathWidth}
        strokeOpacity={pathOpacity}
        strokeLinecap="round"
      />

      {/* Framer Motion Animated Beam Path */}
      {pathD && (
        <motion.path
          d={pathD}
          stroke={`url(#${id})`}
          strokeWidth={pathWidth * 1.8}
          strokeLinecap="round"
          strokeDasharray="45 155"
          filter={`url(#glow-${id})`}
          initial={{ strokeDashoffset: reverse ? 0 : 200 }}
          animate={{ strokeDashoffset: reverse ? 200 : 0 }}
          transition={{
            duration,
            delay,
            ease: [0.45, 0.05, 0.55, 0.95],
            repeat: Infinity,
            repeatType: 'loop',
          }}
        />
      )}
    </svg>
  )
}

/* -------------------------------------------------------------------------- */
/*                               CIRCLE ELEMENT                               */
/* -------------------------------------------------------------------------- */

const Circle = forwardRef<
  HTMLDivElement,
  { className?: string; children?: React.ReactNode; 'aria-label'?: string }
>(({ className, children, 'aria-label': ariaLabel }, ref) => {
  return (
    <div
      ref={ref}
      role="img"
      aria-label={ariaLabel}
      className={cn(
        'z-10 flex size-12 items-center justify-center rounded-2xl border border-border bg-card/90 p-2.5 shadow-sm backdrop-blur-md transition-all duration-300 hover:scale-105 hover:border-primary/40 hover:shadow-md',
        className,
      )}
    >
      {children}
    </div>
  )
})

Circle.displayName = 'Circle'

export { Circle as BeamNode }
