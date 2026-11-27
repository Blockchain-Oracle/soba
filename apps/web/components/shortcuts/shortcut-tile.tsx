'use client'

import { describeDo, describeWhen, type Shortcut } from '@soba/core'
import { ChevronRight, Glasses, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { Tip } from '@/components/ui/tooltip'
import { ago } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DO_ICON, repeatWords, WHEN_ICON } from './words'

/**
 * One shortcut as one row (`50-look.md`: Monday's automation list): the When
 * and Do tiles as a small chain (the coin's logo when the rule names one), the
 * name and the rule in one sentence, then Test on the glasses, the switch,
 * and a menu to edit or delete.
 */
export function ShortcutTile({
  shortcut: s,
  onToggle,
  onTest,
  onEdit,
  onDelete,
  testing,
}: {
  shortcut: Shortcut
  onToggle: (on: boolean) => void
  onTest: () => void
  onEdit: () => void
  onDelete: () => void
  testing: boolean
}) {
  const coin = 'coin' in s.when ? s.when.coin : undefined
  const WhenIcon = WHEN_ICON[s.when.k]
  const DoIcon = DO_ICON[s.do.k]
  return (
    <li className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0 sm:px-5">
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${s.name}`}
        className={cn('flex min-w-0 flex-1 items-center gap-3 text-left', !s.on && 'opacity-60')}
      >
        <span className="flex shrink-0 items-center gap-1" aria-hidden>
          {coin ? (
            <AssetIcon symbol={coin} size="md" />
          ) : (
            <Tile>
              <WhenIcon className="size-4" />
            </Tile>
          )}
          <ChevronRight className="size-3 text-faint" />
          <Tile accent={s.do.k !== 'notify'}>
            <DoIcon className="size-4" />
          </Tile>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-md font-medium text-ink">{s.name}</span>
          <span className="block truncate text-sm text-muted-ink">
            {describeWhen(s.when)} → {describeDo(s.do)}
          </span>
        </span>
        <span className="hidden shrink-0 text-xs text-faint md:block">
          {s.firedAt ? `fired ${ago(s.firedAt)}` : repeatWords(s.repeat, s.cooldownMin)}
        </span>
      </button>
      <Tip label={testing ? 'Sending…' : 'Test on your glasses'}>
        <button
          type="button"
          onClick={onTest}
          disabled={testing}
          aria-label={`Test ${s.name} on your glasses`}
          className="grid size-8 shrink-0 place-items-center rounded-sm text-muted-ink transition-colors hover:bg-control hover:text-ink disabled:opacity-50"
        >
          <Glasses className={cn('size-4', testing && 'animate-pulse')} aria-hidden />
        </button>
      </Tip>
      <Switch checked={s.on} onChange={onToggle} label={`${s.name}: ${s.on ? 'on' : 'off'}`} />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`${s.name}: more`}
          className="grid size-8 shrink-0 place-items-center rounded-sm text-muted-ink transition-colors hover:bg-control hover:text-ink"
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="size-4" aria-hidden />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete} className="text-down">
            <Trash2 className="size-4" aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function Tile({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return (
    <span
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md',
        accent ? 'bg-accent-soft text-accent-ink' : 'bg-control text-body',
      )}
    >
      {children}
    </span>
  )
}
