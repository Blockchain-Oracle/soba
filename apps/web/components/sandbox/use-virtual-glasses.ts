'use client'

import {
  APP,
  type Card,
  type Gesture,
  type GlassView,
  MENU,
  type ServerMessage,
  SOCKET,
  type Tips,
  VOICE,
} from '@soba/core'
import { Navigator } from '@soba/glass-format/navigator'
import { connectSocket, type Socket } from '@soba/glass-format/socket'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type MicFailure, micFailureOf, openMic } from '@/lib/browser-mic'
import { API_ORIGIN } from '@/lib/config'

/**
 * The sandbox's glasses: the real `/ws/glasses` socket, signed
 * in by the guest's cookie (`hello { web: true }`), and the same glass-format
 * Navigator the G2 plugin runs, handling every server message the way
 * `apps/glasses/src/main.ts` does. Only the hardware differs: gestures come
 * from buttons and keys, and voice is typed (the words show on the lens as
 * they're typed, as a live transcript would).
 */

const SEEN_KEY = 'soba.sandbox.seenAt'
const socketUrl = `${API_ORIGIN.replace(/^http/, 'ws')}${SOCKET.path}`

type VoicePhase = 'off' | 'listening' | 'thinking'

export interface VirtualGlasses {
  view: GlassView | null
  state: 'connecting' | 'open' | 'closed'
  /** A finger on the temple or the R1 ring. `long` opens the typed microphone. */
  gesture: (g: Gesture) => void
  /** The glasses' menu (the OS overlay on the G2). */
  menu: (itemId: number) => void
  voice: VoicePhase
  /** While listening: what's typed so far, shown on the lens as it comes. */
  typing: (text: string) => void
  /** Send what was typed, as if it had been said. */
  say: (text: string) => void
  /** Drop the command: nothing is sent. */
  cancelVoice: () => void
  /** The last thing the lens was told (for the page's cues): a gesture, a menu pick, a send. */
  lastInput: { what: string; at: number } | null
  /** An alert could take over the lens now (false on a review, a Result, voice or a frame). */
  passive: boolean
  /** What the menu's switches say now (Pause or Resume). */
  menuState: () => { paused: boolean; mode?: 'live' | 'test' }
  /**
   * Hold to talk with the browser's microphone: start on the press, end on the
   * release. Audio goes to the same voice session the G2 uses (16 kHz PCM), so
   * the lens shows the live caption and then the answer or read-back.
   */
  talk: { start: () => void; end: () => void }
  /** Why the microphone didn't open (the browser refused it, or there is none). */
  micError: MicFailure | null
}

function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0
  } catch {
    return 0
  }
}

export function useVirtualGlasses(enabled: boolean): VirtualGlasses {
  const [, redraw] = useState(0)
  const [state, setState] = useState<VirtualGlasses['state']>('connecting')
  const [voice, setVoice] = useState<VoicePhase>('off')
  const [lastInput, setLastInput] = useState<VirtualGlasses['lastInput']>(null)
  const socket = useRef<Socket | null>(null)
  const seenAt = useRef(0)
  const tips = useRef<Tips>('auto')
  const reported = useRef('')
  const nav = useRef<Navigator | null>(null)
  const stopMic = useRef<(() => void) | null>(null)
  const opening = useRef(false)
  /** Bumped by every press, cancel and teardown: a mic granted for an older one is closed on arrival. */
  const micRun = useRef(0)
  const releasedEarly = useRef(false)
  const tail = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [micError, setMicError] = useState<MicFailure | null>(null)
  /** The mic goes off: a held press ended, the server answered, or the connection dropped. Refs only, so stable. */
  const closeMic = useCallback(() => {
    if (tail.current) clearTimeout(tail.current)
    tail.current = null
    stopMic.current?.()
    stopMic.current = null
  }, [])
  if (!nav.current) {
    nav.current = new Navigator({
      act: (cardId, actionId, requestId, terms) => {
        setLastInput({ what: 'send', at: Date.now() })
        return (
          socket.current?.send({ t: 'act', cardId, actionId, requestId, ...(terms ? { terms } : {}) }) ??
          false
        )
      },
      // Double-tap on Home closes the app on the glasses; in the browser it stays home.
      exit: () => nav.current?.goHome(),
      changed: () => redraw((n) => n + 1),
      seen: (at) => {
        seenAt.current = Math.max(seenAt.current, at)
        try {
          localStorage.setItem(SEEN_KEY, String(seenAt.current))
        } catch {}
      },
      skip: (actionId) => void socket.current?.send({ t: 'skip', actionId }),
      older: (cursor) => void socket.current?.send({ t: 'activityOlder', cursor }),
    })
  }
  const navigator = nav.current

  useEffect(() => {
    if (!enabled) return
    seenAt.current = readSeen()
    const onMessage = (message: ServerMessage) => {
      switch (message.t) {
        case 'deck':
          navigator.setDeck(message.cards)
          return
        case 'interrupt':
          if (message.voice) {
            setVoice('off')
            closeMic()
          }
          navigator.showInterrupt(message.card, { open: message.open, voice: message.voice })
          return
        case 'voice':
          if (message.state === 'off') {
            setVoice('off')
            closeMic()
            navigator.voiceEnd()
          } else navigator.voiceHeard(message.state, message.text)
          return
        case 'actStatus':
          navigator.actFinished(message.requestId, message.card, message.status, message.actionId)
          return
        case 'voiceYes':
          // "Yes" sends the read-back in front after its 5 s bar; with none in front, say so.
          if (!navigator.voiceYes())
            navigator.showInterrupt(
              notice(['Nothing to say yes to', 'Say yes while a review is on the lens']),
            )
          return
        case 'activity':
          navigator.setActivity(message.items, seenAt.current, {
            more: message.more,
            older: message.older,
            cursor: message.cursor,
          })
          return
        case 'withdraw':
          navigator.withdraw(message.cardId, message.reason)
          return
        case 'prefs':
          if (message.tips) tips.current = message.tips
          redraw((n) => n + 1)
          return
        case 'error':
          // The demo's hour is up (or the cookie is gone): the page shows it; the lens says so too.
          navigator.showInterrupt(notice(['Sōba can’t open these glasses', message.message.slice(0, 40)]))
          return
        default:
          return
      }
    }
    socket.current = connectSocket({
      url: socketUrl,
      onOpen: () => {
        reported.current = ''
        socket.current?.send({
          t: 'hello',
          web: true,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          appVersion: 'web',
          launchSource: 'unknown',
        })
      },
      onState: (next) => {
        setState(next)
        // The server's half of a command is gone with the connection.
        if (next !== 'open' && navigator.inVoice) {
          setVoice('off')
          navigator.voiceEnd()
        }
      },
      onMessage,
    })
    // Ages ("now", "5s") and frame countdowns move on their own.
    const ticker = setInterval(() => redraw((n) => n + 1), 1_000)
    return () => {
      clearInterval(ticker)
      micRun.current++
      opening.current = false
      closeMic()
      socket.current?.close()
      socket.current = null
    }
  }, [enabled, navigator, closeMic])

  const view = navigator.view({
    now: Date.now(),
    connected: state === 'open',
    pictures: true,
    tips: tips.current === 'auto' ? 'full' : tips.current,
  })

  // Everything is on screen the moment React paints it: a frame's one-second guard starts now.
  useEffect(() => {
    navigator.drawn()
    if (!view) return
    // The website's own mirror (the Glasses page inside the phone) shows the same lens.
    const key = JSON.stringify(view)
    if (key === reported.current) return
    if (socket.current?.send({ t: 'view', view }) !== false) reported.current = key
  })

  const startTalking = useCallback(() => {
    if (!navigator.canTalk || navigator.inVoice) return
    navigator.voiceStart('hold')
    setVoice('listening')
  }, [navigator])

  const cancelVoice = useCallback(() => {
    if (!navigator.inVoice) return
    // A mic still being granted is dropped the moment it arrives.
    micRun.current++
    opening.current = false
    closeMic()
    socket.current?.send({ t: 'voiceCancel' })
    navigator.voiceEnd()
    setVoice('off')
  }, [navigator, closeMic])

  /** Release (or the mic failing): keep listening a moment for the last syllable, then hand over. */
  const talkEnd = useCallback(() => {
    if (opening.current) {
      releasedEarly.current = true
      return
    }
    if (!stopMic.current || tail.current) return
    navigator.voiceHeard('thinking')
    setVoice('thinking')
    tail.current = setTimeout(() => {
      tail.current = null
      closeMic()
      socket.current?.send({ t: 'voice', on: false })
    }, VOICE.tailMs)
  }, [navigator, closeMic])

  const talkStart = useCallback(() => {
    if (!navigator.canTalk || navigator.inVoice || opening.current) return
    setMicError(null)
    setLastInput({ what: 'long', at: Date.now() })
    navigator.voiceStart('hold')
    setVoice('listening')
    if (socket.current?.send({ t: 'voice', on: true }) === false) {
      navigator.voiceEnd()
      setVoice('off')
      return
    }
    opening.current = true
    releasedEarly.current = false
    const run = ++micRun.current
    void openMic((pcm) => socket.current?.sendBinary(pcm))
      .then((stop) => {
        // Cancelled (or the page left) while the browser asked: close it at once, send nothing.
        if (run !== micRun.current) {
          stop()
          return
        }
        stopMic.current = stop
        opening.current = false
        if (releasedEarly.current) talkEnd()
      })
      .catch((error: unknown) => {
        if (run !== micRun.current) return
        opening.current = false
        setMicError(micFailureOf(error))
        socket.current?.send({ t: 'voiceCancel' })
        navigator.voiceEnd()
        setVoice('off')
      })
  }, [navigator, talkEnd])

  const gesture = useCallback(
    (g: Gesture) => {
      setLastInput({ what: g, at: Date.now() })
      if (navigator.inVoice) {
        if (g === 'double') cancelVoice()
        return
      }
      if (g === 'long') {
        startTalking()
        return
      }
      if (g === 'release') return
      navigator.gesture(g)
    },
    [navigator, startTalking, cancelVoice],
  )

  const menu = useCallback(
    (itemId: number) => {
      setLastInput({ what: `menu:${itemId}`, at: Date.now() })
      if (itemId === MENU.home) navigator.goHome()
      else if (itemId === MENU.newTrade) navigator.newTrade()
      else if (itemId === MENU.activity) navigator.showActivity()
      else if (itemId === MENU.voice) startTalking()
      else if (itemId === MENU.help) navigator.showHelp()
      else if (itemId === MENU.pause) socket.current?.send({ t: 'mute', on: !navigator.menuState().paused })
      // Real ⇄ Practice is the server's: the lens and the website switch together.
      else socket.current?.send({ t: 'menu', itemId })
    },
    [navigator, startTalking],
  )

  const typing = useCallback(
    (text: string) => {
      if (navigator.inVoice) navigator.voiceHeard('listening', text)
    },
    [navigator],
  )

  const say = useCallback(
    (text: string) => {
      const words = text.trim()
      if (!words) return
      if (!navigator.inVoice) navigator.voiceStart('tap')
      navigator.voiceHeard('thinking', words)
      setVoice('thinking')
      setLastInput({ what: 'say', at: Date.now() })
      if (socket.current?.send({ t: 'say', text: words }) === false) {
        navigator.voiceEnd()
        setVoice('off')
      }
    },
    [navigator],
  )

  return {
    view,
    state,
    gesture,
    menu,
    voice,
    typing,
    say,
    cancelVoice,
    lastInput,
    passive: navigator.passive,
    menuState: () => navigator.menuState(),
    talk: { start: talkStart, end: talkEnd },
    micError,
  }
}

/** A plain card made in the page (no network needed), as the plugin makes them. */
function notice(lines: string[]): Card {
  return {
    id: `notice-${Date.now()}`,
    kind: 'notice',
    title: APP.name,
    body: lines.map((text, i) => ({ text, tone: i === 0 ? 'bright' : 'dim' })),
    hint: 'Double-tap: back',
    actions: [],
  }
}
