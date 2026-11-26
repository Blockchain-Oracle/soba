import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/**
 * Siri Orb, from 21st.dev (@m.umairwaheedansari, the most downloaded orb).
 * Ask Sōba's face: on the sidebar button, the phone's Ask tab, the panel's
 * greeting and beside each answer. Adapted: Sōba's orb colours (violet, pink,
 * sky) and the CSS moved to globals.css (`.siri-orb`) so it costs nothing to
 * render many. `speed` is seconds per turn; thinking turns it faster.
 */
export function SiriOrb({
  size = 24,
  speed = 20,
  className,
}: {
  size?: number
  speed?: number
  className?: string
}) {
  const style = {
    width: size,
    height: size,
    '--c1': 'var(--soba-orb-1)',
    '--c2': 'var(--soba-orb-2)',
    '--c3': 'var(--soba-orb-3)',
    '--animation-duration': `${speed}s`,
    '--blur-amount': `${Math.max(size * 0.08, 2)}px`,
    '--contrast-amount': Math.max(size * 0.003, 1.8),
  } as CSSProperties
  return <span aria-hidden className={cn('siri-orb shrink-0', className)} style={style} />
}
