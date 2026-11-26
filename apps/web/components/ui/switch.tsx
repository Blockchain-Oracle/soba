'use client'

import { cn } from '@/lib/utils'

/**
 * An on/off switch (a button with role="switch"): Space or Enter toggles it,
 * screen readers hear its name and state. The thumb slides on the same
 * tokens as the segmented control.
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  /** Names the switch for screen readers (the visible label sits beside it). */
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'touch-target relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200',
        'disabled:opacity-45',
        checked ? 'bg-accent' : 'bg-control-hover ring-1 ring-rule ring-inset',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-5 rounded-full shadow-sm transition-transform duration-200 motion-reduce:transition-none',
          // On: a dark knob on the pale mint track; off: a pale knob on the fog.
          checked ? 'translate-x-4 bg-on-accent' : 'translate-x-0 bg-ink',
        )}
      />
    </button>
  )
}
