import { cn } from '@/lib/utils'

/** A key or shortcut as it appears on the keyboard: ⌘K. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-xs bg-control px-1 font-sans text-2xs font-medium text-muted-ink ring-1 ring-hairline ring-inset',
        className,
      )}
    >
      {children}
    </kbd>
  )
}
