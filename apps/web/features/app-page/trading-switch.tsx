'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Switch } from '@/components/ui/switch'
import { api, type ConnectionDto } from '@/lib/api'
import { keys } from '@/lib/queries'

/**
 * Trading on or off for one login (plan R4-7). Off, the app still shows its
 * numbers on the website and the glasses, but Sōba sends nothing there: no
 * lens action, spoken order, website trade or shortcut.
 */
export function TradingSwitch({ connection, name }: { connection: ConnectionDto; name: string }) {
  const client = useQueryClient()
  const on = connection.meta.tradingPaused !== true
  const toggle = useMutation({
    mutationFn: (next: boolean) =>
      api(`/api/connections/${connection.id}/trading`, { method: 'PUT', json: { on: next } }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.connections })
      void client.invalidateQueries({ queryKey: ['portfolio'] })
      void client.invalidateQueries({ queryKey: ['activity'] })
    },
  })
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2.5 ring-1 ring-hairline ring-inset">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{on ? 'Trading on' : 'Trading paused'}</p>
        <p className="text-xs text-muted-ink">
          {on ? 'Sōba can act here when you confirm' : 'Shows its numbers; sends nothing'}
        </p>
      </div>
      <Switch
        checked={toggle.isPending ? (toggle.variables ?? on) : on}
        onChange={(next) => toggle.mutate(next)}
        disabled={toggle.isPending}
        label={`Trading on ${name}`}
      />
    </div>
  )
}
