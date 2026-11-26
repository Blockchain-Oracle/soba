'use client'

import { Check, CircleAlert } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { type ReactNode, useRef } from 'react'
import useMeasure from 'react-use-measure'
import { cn } from '@/lib/utils'

/**
 * Steps for a task that moves on its own (a wallet answers, the server checks
 * a key), from the 21st pick "Wizard Steps" (ddoemonn): a named rail where done
 * steps get a check and the current one its number, and panels that slide in
 * the direction of travel. Controlled: the flow's state sets `index`. A failed
 * step shows its error on the rail and in its own panel, never elsewhere.
 */
export interface WizardStep {
  id: string
  label: string
}

const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.5 } as const

export function WizardSteps({
  steps,
  index,
  failed = false,
  children,
  className,
}: {
  steps: readonly WizardStep[]
  index: number
  /** The current step failed: the rail marks it, the panel shows why. */
  failed?: boolean
  /** The current step's panel. */
  children: ReactNode
  className?: string
}) {
  const reduced = useReducedMotion()
  const last = useRef(index)
  const direction = index >= last.current ? 1 : -1
  last.current = index
  const [ref, bounds] = useMeasure()
  const current = steps[index]

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      <ol aria-label="Steps" className="flex items-center gap-2">
        {steps.map((step, i) => {
          const done = i < index
          const now = i === index
          return (
            <li
              key={step.id}
              aria-current={now ? 'step' : undefined}
              className="flex min-w-0 flex-1 flex-col gap-1.5"
            >
              <span className="relative h-1 overflow-hidden rounded-full bg-control">
                <motion.span
                  className={cn(
                    'absolute inset-y-0 left-0 rounded-full',
                    now && failed ? 'bg-down' : 'bg-ink',
                  )}
                  initial={false}
                  animate={{ width: done || now ? '100%' : '0%' }}
                  transition={reduced ? { duration: 0 } : SPRING}
                />
              </span>
              <span
                className={cn(
                  'flex items-center gap-1 truncate text-xs',
                  now ? (failed ? 'text-down' : 'text-ink') : done ? 'text-muted-ink' : 'text-faint',
                )}
              >
                {done ? <Check className="size-3 shrink-0" aria-hidden /> : null}
                {now && failed ? <CircleAlert className="size-3 shrink-0" aria-hidden /> : null}
                {step.label}
              </span>
            </li>
          )
        })}
      </ol>

      <motion.div
        animate={{ height: bounds.height || 'auto' }}
        transition={reduced ? { duration: 0 } : SPRING}
        className="relative overflow-hidden"
      >
        <div ref={ref}>
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.div
              key={current?.id ?? index}
              custom={direction}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: direction * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: direction * -24 }}
              transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 260, damping: 34 }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  )
}
