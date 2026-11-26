'use client'

import { describeDo, describeWhen, type Shortcut } from '@soba/core'
import { ArrowDown, Glasses, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { ago } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DO_ICON, repeatWords, WHEN_ICON } from './words'

/**
 * One shortcut as a When → Do card, adapted from 21st.dev's "Trigger to
 * Action" (ziegfiroyt): a When row and a Do row joined by an arrow, each with
 * its tile. Ours puts the coin's logo in the When tile when the rule names a
 * coin, and adds the switch, Test on glasses, and a menu to edit or delete.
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
    <li
      className={cn(
        'flex flex-col gap-2 rounded-lg border border-hairline bg-surface p-3 shadow-xs transition-opacity',
        !s.on && 'opacity-70',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-md font-medium text-ink">{s.name}</span>
        <Switch checked={s.on} onChange={onToggle} label={`${s.name}: ${s.on ? 'on' : 'off'}`} />
      </div>
      <div className="flex flex-col gap-1">
        <Row
          kind="When"
          tile={
            coin ? (
              <AssetIcon symbol={coin} size="lg" />
            ) : (
              <Tile>
                <WhenIcon className="size-4" aria-hidden />
              </Tile>
            )
          }
          text={describeWhen(s.when)}
        />
        <div className="flex justify-center py-0.5" aria-hidden>
          <span className="grid size-5 place-items-center rounded-full border border-hairline bg-control">
            <ArrowDown className="size-3 text-muted-ink" />
          </span>
        </div>
        <Row
          kind="Do"
          tile={
            <Tile accent={s.do.k !== 'notify'}>
              <DoIcon className="size-4" aria-hidden />
            </Tile>
          }
          text={describeDo(s.do)}
        />
      </div>
      <div className="flex items-center gap-2 pt-1">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-ink">
          {repeatWords(s.repeat, s.cooldownMin)}
          {s.firedAt ? ` · fired ${ago(s.firedAt)}` : ''}
        </span>
        <Button variant="ghost" size="sm" onClick={onTest} disabled={testing}>
          <Glasses className="size-4" aria-hidden />
          {testing ? 'Sending…' : 'Test'}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${s.name}: more`}
            className="grid size-8 place-items-center rounded-sm text-muted-ink transition-colors hover:bg-control hover:text-ink"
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
      </div>
    </li>
  )
}

function Row({ kind, tile, text }: { kind: string; tile: ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-hairline p-2">
      {tile}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-2xs font-semibold tracking-wide text-muted-ink uppercase">{kind}</span>
        <span className="truncate text-sm text-ink">{text}</span>
      </div>
    </div>
  )
}

function Tile({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-md',
        accent ? 'bg-accent-soft text-accent-ink' : 'bg-control text-body',
      )}
    >
      {children}
    </span>
  )
}
