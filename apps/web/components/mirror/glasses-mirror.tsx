'use client'

import { type GlassView, MirrorMessageSchema, type SessionSummary } from '@soba/core'
import { useEffect, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { API_ORIGIN } from '@/lib/config'
import { cn } from '@/lib/utils'

export type Presence = 'online' | 'offline' | 'connecting'

/**
 * The live link to your lens. The glasses report every screen they draw and the
 * API relays it here with the numbers behind the session card, so the website
 * shows the lens itself, not a re-render of data.
 */
export function useMirror(): { view: GlassView | null; presence: Presence; summary: SessionSummary | null } {
  const [view, setView] = useState<GlassView | null>(null)
  const [presence, setPresence] = useState<Presence>('connecting')
  const [summary, setSummary] = useState<SessionSummary | null>(null)

  useEffect(() => {
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    let stopped = false

    const open = () => {
      socket = new WebSocket(`${API_ORIGIN.replace(/^http/, 'ws')}/ws/mirror`)
      socket.onopen = () => {
        attempt = 0
      }
      socket.onmessage = (event) => {
        const parsed = MirrorMessageSchema.safeParse(JSON.parse(String(event.data)))
        if (!parsed.success) return
        if (parsed.data.t === 'view') setView(parsed.data.view)
        else if (parsed.data.t === 'summary') setSummary(parsed.data.summary)
        else setPresence(parsed.data.glasses)
      }
      socket.onclose = () => {
        if (stopped) return
        setPresence('connecting')
        retry = setTimeout(open, Math.min(10_000, 500 * 2 ** attempt++))
      }
    }
    open()
    return () => {
      stopped = true
      if (retry) clearTimeout(retry)
      socket?.close()
    }
  }, [])

  return { view, presence, summary }
}

export function PresenceChip({ presence }: { presence: Presence }) {
  return (
    <span className="eyebrow flex items-center gap-2" role="status">
      <span
        className={cn(
          'size-1.5 rounded-full',
          presence === 'online'
            ? 'bg-status shadow-[0_0_8px_var(--soba-status)]'
            : presence === 'offline'
              ? 'bg-outline'
              : 'animate-pulse bg-caption',
        )}
      />
      {presence === 'online'
        ? 'Live from your glasses'
        : presence === 'offline'
          ? 'Glasses closed'
          : 'Connecting'}
    </span>
  )
}

/** Compact mirror for places outside the glasses page. */
export function GlassesMirror({ className }: { className?: string }) {
  const { view, presence } = useMirror()
  return (
    <Lens
      className={className}
      view={view}
      empty={presence === 'offline' ? 'Open Sōba on your glasses' : 'Waiting for your glasses…'}
      label={<PresenceChip presence={presence} />}
    />
  )
}
