import type { ButtonHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/utils'

/**
 * Actions (Kraken reference): compact rounded rectangles, never pills.
 * 48px (md) or 36px (sm), 12px corners, medium-weight verb labels.
 * - primary: the one main action. Ink on light; lens green inside a `.stage`.
 * - soft: a tinted repeat of an action, subordinate to the primary.
 * - secondary: a quiet outlined alternative beside the primary.
 * - ghost: text-only, for headers and inline links.
 */
type Variant = 'primary' | 'soft' | 'secondary' | 'ghost'
type Size = 'md' | 'sm'

export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', className?: string): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-[12px] font-medium whitespace-nowrap transition-colors duration-150 ease-[cubic-bezier(.4,0,.2,1)] disabled:pointer-events-none disabled:opacity-40',
    size === 'md' ? 'h-12 px-4 text-base' : 'touch-target h-9 px-3 text-sm',
    variant === 'primary' && 'bg-action text-on-action hover:bg-action-hover',
    variant === 'soft' && 'bg-soft text-command hover:bg-soft-hover',
    variant === 'secondary' &&
      'bg-panel text-headline shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-control',
    variant === 'ghost' && 'text-body hover:bg-control hover:text-headline',
    className,
  )
}

export function CommandButton({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  ref?: Ref<HTMLButtonElement>
}) {
  return <button type="button" {...props} className={buttonClasses(variant, size, className)} />
}
