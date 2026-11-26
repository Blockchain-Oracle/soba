'use client'

import type { AlertNotice, Card, GlassView, Portfolio } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import { BellRing } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { API_ORIGIN } from '@/lib/config'
import { splitSummary } from '@/lib/format'
import { keys, type Source } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'

/**
 * The live link for a dashboard: one socket that writes fresh numbers into the
 * query cache (portfolio), refetches what changed (mode, activity) and keeps
 * what the glasses show for the glasses card. `me` uses the signed-in socket;
 * `demo` the public demo's.
 */

export type GlassesPresence = 'connecting' | 'online' | 'offline'

interface LiveState {
  source: Source
  /** The socket is open and data is streaming. */
  connected: boolean
  presence: GlassesPresence
  /** What your glasses show right now (signed in), if they are on. */
  view: GlassView | null
  /** The demo's glasses deck (demo only). */
  deck: Card[]
}

const LiveContext = createContext<LiveState>({
  source: 'me',
  connected: false,
  presence: 'connecting',
  view: null,
  deck: [],
})

const RECONNECT_MS = [1_000, 3_000, 10_000]
/** A drop shorter than this (a blip, a tab coming back) isn't worth mentioning. */
const PAUSED_AFTER_MS = 5_000
/** How long "Live again" stays up once the numbers flow again. */
const BACK_SHOWN_MS = 3_000
/** How long an alert toast stays (it is in Activity for good). */
const ALERT_SHOWN_MS = 12_000

export function LiveProvider({ source, children }: { source: Source; children: ReactNode }) {
  const client = useQueryClient()
  const [state, setState] = useState<LiveState>({
    source,
    connected: false,
    presence: 'connecting',
    view: null,
    deck: [],
  })
  const [alert, setAlert] = useState<AlertNotice | null>(null)

  useEffect(() => {
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    let stopped = false
    const path = source === 'demo' ? '/ws/demo' : '/ws/mirror'

    const open = () => {
      if (stopped || document.hidden) return
      socket = new WebSocket(`${API_ORIGIN.replace(/^http/, 'ws')}${path}`)
      socket.onopen = () => {
        // Anything missed while disconnected is read again.
        if (attempt > 0) void client.invalidateQueries({ queryKey: keys.portfolio(source) })
        attempt = 0
        setState((s) => ({ ...s, connected: true }))
      }
      socket.onmessage = (event) => {
        let m: {
          t?: string
          portfolio?: Portfolio
          view?: GlassView
          glasses?: GlassesPresence
          cards?: Card[]
          alert?: AlertNotice
        }
        try {
          m = JSON.parse(String(event.data))
        } catch {
          return
        }
        switch (m.t) {
          case 'portfolio':
            if (m.portfolio) client.setQueryData(keys.portfolio(source), m.portfolio)
            return
          case 'mode':
            void client.invalidateQueries({ queryKey: keys.me })
            void client.invalidateQueries({ queryKey: keys.portfolio(source) })
            void client.invalidateQueries({ queryKey: ['history', source] })
            return
          case 'activity':
            void client.invalidateQueries({ queryKey: ['activity'] })
            // A call arriving or being copied shows in Activity; the Telegram page follows.
            void client.invalidateQueries({ queryKey: keys.calls })
            return
          case 'presence':
            if (m.glasses) {
              const glasses = m.glasses
              setState((s) => ({ ...s, presence: glasses, view: glasses === 'offline' ? null : s.view }))
            }
            return
          case 'view':
            if (m.view) {
              const view = m.view
              setState((s) => ({ ...s, view }))
            }
            return
          case 'deck':
            if (Array.isArray(m.cards)) {
              const deck = m.cards
              setState((s) => ({ ...s, deck }))
            }
            return
          case 'alert':
            if (m.alert) setAlert(m.alert)
            return
          case 'prefs':
            void client.invalidateQueries({ queryKey: keys.alertPrefs })
            return
          case 'watchlist':
            void client.invalidateQueries({ queryKey: keys.watchlist })
            return
          case 'shortcuts':
            void client.invalidateQueries({ queryKey: keys.shortcuts })
            return
        }
      }
      socket.onclose = () => {
        setState((s) => ({ ...s, connected: false }))
        if (stopped || document.hidden) return
        retry = setTimeout(open, RECONNECT_MS[Math.min(attempt++, RECONNECT_MS.length - 1)])
      }
    }

    // A hidden tab lets go (the server's streams can rest); it picks up on return.
    const onVisibility = () => {
      if (document.hidden) socket?.close()
      else if (!socket || socket.readyState === WebSocket.CLOSED) {
        attempt = 1
        open()
      }
    }

    open()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      if (retry) clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisibility)
      socket?.close()
    }
  }, [client, source])

  return (
    <LiveContext.Provider value={state}>
      <ConnectionNotice connected={state.connected} />
      {children}
      <AlertToast alert={alert} onClose={() => setAlert(null)} />
    </LiveContext.Provider>
  )
}

/**
 * Says when live numbers stop and start again, on screen and to screen readers
 * (one polite status line, so ticking numbers are never announced).
 */
function ConnectionNotice({ connected }: { connected: boolean }) {
  const [notice, setNotice] = useState<'paused' | 'back' | null>(null)
  const paused = useRef(false)
  const opened = useRef(false)

  useEffect(() => {
    if (connected) {
      opened.current = true
      if (!paused.current) return
      paused.current = false
      setNotice('back')
      const hide = setTimeout(() => setNotice(null), BACK_SHOWN_MS)
      return () => clearTimeout(hide)
    }
    // Only after the first connection, and only while someone is looking.
    if (!opened.current) return
    const wait = setTimeout(() => {
      if (document.hidden) return
      paused.current = true
      setNotice('paused')
    }, PAUSED_AFTER_MS)
    return () => clearTimeout(wait)
  }, [connected])

  return (
    <div role="status">
      {notice === 'paused' && (
        <p className="mb-4 flex w-fit items-center gap-2 rounded-sm bg-warn-soft px-3 py-1.5 text-sm font-medium text-warn">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-warn" />
          Live updates paused, reconnecting…
        </p>
      )}
      {notice === 'back' && (
        <p className="mb-4 flex w-fit items-center gap-2 rounded-sm bg-up-soft px-3 py-1.5 text-sm font-medium text-up">
          <span aria-hidden className="size-1.5 rounded-full bg-up" />
          Live again
        </p>
      )}
    </div>
  )
}

/**
 * An alert that fired while this page is open: the same words as the lens, as
 * a toast, for anyone without glasses on. Activity keeps it for good.
 */
function AlertToast({ alert, onClose }: { alert: AlertNotice | null; onClose: () => void }) {
  const router = useRouter()
  useEffect(() => {
    if (!alert) return
    // A sentence on the website (the lens's clipped lines read oddly in a
    // toast). What follows the summary's last " · " (a fill's dollar value, a
    // market's name) moves under it beside the app, so the headline stays one line.
    const [headline, tail] = alert.summary
      ? splitSummary(alert.summary)
      : [alert.lines[0] ?? alert.title, null]
    toast(headline, {
      id: alert.replaces,
      description: alert.summary
        ? [alert.title, tail].filter(Boolean).join(' · ')
        : [alert.title, ...alert.lines.slice(1, 3)].join(' · '),
      icon: <BellRing className="size-4 text-accent-ink" aria-hidden />,
      duration: ALERT_SHOWN_MS,
      action: { label: 'Activity', onClick: () => router.push(`${ROUTES.activity}?kind=alerts`) },
    })
    onClose()
  }, [alert, onClose, router])
  return null
}

export function useLive(): LiveState {
  return useContext(LiveContext)
}
