'use client'
import NumberFlow, { type Format, useCanAnimate } from '@number-flow/react'
import { ArrowUp } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '@/lib/utils'

const MotionNumberFlow = motion.create(NumberFlow)
const MotionArrowUp = motion.create(ArrowUp)

/** Adapted for Sōba: token colours, regular weight, caller-set size and number format. */
export function PriceWithDiff({
  value,
  diff,
  className,
  format = { style: 'currency', currency: 'USD' },
}: {
  value: number
  diff: number
  className?: string
  format?: Format
}) {
  const canAnimate = useCanAnimate()

  return (
    <span className={cn('flex items-center gap-3', className)}>
      <NumberFlow value={value} className="text-headline tabular-nums" format={format} />
      <motion.span
        className={cn(
          diff >= 0 ? 'bg-up text-on-command' : 'bg-down text-white',
          'inline-flex items-center px-[0.35em] py-[0.1em] text-[0.34em] transition-colors duration-300',
        )}
        style={{ borderRadius: 999 }}
        layout={canAnimate}
        transition={{ layout: { duration: 0.9, bounce: 0, type: 'spring' } }}
      >
        {' '}
        <MotionArrowUp
          className="mr-0.5 size-[0.75em]"
          absoluteStrokeWidth
          strokeWidth={3}
          transition={{
            rotate: { type: 'spring', duration: 0.5, bounce: 0 },
          }}
          animate={{ rotate: diff > 0 ? 0 : -180 }}
          initial={false}
        />{' '}
        <MotionNumberFlow
          value={diff}
          className="font-medium"
          format={{ style: 'percent', maximumFractionDigits: 2 }}
          layout={canAnimate}
          layoutRoot={canAnimate}
        />{' '}
      </motion.span>
    </span>
  )
}
