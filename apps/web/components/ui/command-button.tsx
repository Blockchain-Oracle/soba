import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/**
 * Pill actions (Neon reference): 44px, 28px side padding, plain verb labels.
 * - primary: white pill, the default action on a screen
 * - secondary: outlined pill beside it
 * - command: green pill with mono text, the single direct "start" action
 * Square panels and pill actions are a deliberate contrast; never round a panel.
 */
type Variant = 'primary' | 'secondary' | 'command' | 'ghost'
type Size = 'md' | 'sm'

export function pillClasses(variant: Variant = 'primary', size: Size = 'md', className?: string): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-full whitespace-nowrap transition-colors duration-200 ease-[cubic-bezier(.4,0,.2,1)] disabled:pointer-events-none disabled:opacity-40',
    size === 'md' ? 'h-11 px-7 text-base' : 'h-9 px-[18px] text-[15px]',
    variant === 'primary' && 'bg-headline font-medium text-canvas hover:bg-body',
    variant === 'secondary' && 'border border-outline text-headline hover:border-headline',
    variant === 'command' && 'bg-command font-mono font-medium text-on-command hover:brightness-110',
    variant === 'ghost' && 'text-body hover:text-headline',
    className,
  )
}

export function CommandButton({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type="button" {...props} className={pillClasses(variant, size, className)} />
}
