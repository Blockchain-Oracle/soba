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
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-command disabled:opacity-50',
        checked ? 'bg-command' : 'bg-control shadow-[inset_0_0_0_1px_var(--soba-field)]',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-5 rounded-full bg-panel shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 motion-reduce:transition-none',
          checked ? 'translate-x-4' : 'translate-x-0',
        )}
      />
    </button>
  )
}
