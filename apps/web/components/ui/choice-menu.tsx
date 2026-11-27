'use client'

import { ChevronDown } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export interface Choice {
  value: string
  label: string
}

const trigger =
  'flex h-8 shrink-0 items-center gap-1 rounded-md bg-control px-2.5 text-sm font-medium text-ink transition-colors hover:bg-control-hover disabled:opacity-40'

/**
 * A setting's value as a small button with its other choices in a menu: one
 * line per setting instead of a row of chips under every one. `lead` reads in
 * front of the value ("within 10%").
 */
export function ChoiceMenu({
  label,
  value,
  options,
  onChange,
  lead,
  disabled,
  className,
}: {
  /** What the setting is, for screen readers. */
  label: string
  value: string
  options: Choice[]
  onChange: (value: string) => void
  lead?: string
  disabled?: boolean
  className?: string
}) {
  const shown = options.find((o) => o.value === value)?.label ?? value
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`${label}: ${lead ?? ''} ${shown}. Change`}
        className={cn(trigger, className)}
      >
        {lead && <span className="font-normal text-muted-ink">{lead}</span>}
        <span className="num">{shown}</span>
        <ChevronDown className="size-3.5 text-faint" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-28">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} className="num">
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
