import type { ButtonHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/utils'

/**
 * Every button in Sōba (Zentra: compact rounded rectangles, one strong action).
 * - primary: the one main action on a screen: the accent, lit from above.
 * - secondary: a white, outlined alternative beside the primary.
 * - soft: a tinted repeat of an action, quieter than the primary.
 * - ghost: text only, for toolbars and inline actions.
 * - danger: the destructive confirm (disconnect, unlink, delete).
 * - ghost-danger: the quiet trigger that opens a destructive confirm.
 * - on-stage: a secondary on the landing's dark stage.
 * Sizes: sm 32px, md 40px, lg 48px. `icon` makes it square.
 */
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'soft'
  | 'ghost'
  | 'danger'
  | 'ghost-danger'
  | 'on-stage'
export type ButtonSize = 'sm' | 'md' | 'lg'

const SIZE: Record<ButtonSize, string> = {
  sm: 'touch-target h-8 gap-1.5 rounded-sm px-3 text-sm',
  md: 'h-10 gap-2 rounded-md px-4 text-md',
  lg: 'h-12 gap-2 rounded-md px-5 text-base',
}
const ICON: Record<ButtonSize, string> = {
  sm: 'touch-target size-8 rounded-sm',
  md: 'size-10 rounded-md',
  lg: 'size-12 rounded-md',
}
const VARIANT: Record<ButtonVariant, string> = {
  primary: 'accent-fill shadow-xs hover:brightness-[1.06] active:brightness-95',
  secondary: 'bg-surface text-ink shadow-sm hover:bg-raised',
  soft: 'bg-accent-soft text-accent-ink hover:bg-accent-soft-hover',
  ghost: 'text-body hover:bg-control hover:text-ink',
  danger: 'bg-down text-on-down hover:brightness-110',
  'ghost-danger': 'text-muted-ink hover:bg-down-soft hover:text-down',
  'on-stage': 'bg-white/10 text-on-stage ring-1 ring-white/16 ring-inset hover:bg-white/16',
}

export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
  options: { icon?: boolean } = {},
): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,color,filter,box-shadow] duration-150 ease-out disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0',
    options.icon ? ICON[size] : SIZE[size],
    VARIANT[variant],
    className,
  )
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon = false,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Square, for a lone icon (give it an aria-label). */
  icon?: boolean
  ref?: Ref<HTMLButtonElement>
}) {
  return <button type="button" {...props} className={buttonClasses(variant, size, className, { icon })} />
}
