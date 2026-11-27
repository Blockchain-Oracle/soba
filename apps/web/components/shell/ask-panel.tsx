'use client'

import type { Portfolio, TradeReceipt } from '@soba/core'
import {
  ArrowUp,
  CircleAlert,
  CircleDollarSign,
  Mic,
  RefreshCw,
  ShieldAlert,
  Square,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { motion } from 'motion/react'
import Link from 'next/link'
import { type ComponentType, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { Change, Money } from '@/components/kit/money'
import { MoneyResult, TicketCard } from '@/components/kit/money-flow'
import { Button, buttonClasses } from '@/components/ui/button'
import {
  PromptInput,
  PromptInputAction,
  PromptInputActions,
  PromptInputTextarea,
  VoiceRecorder,
} from '@/components/ui/prompt-input'
import { ResponsiveSheet, SHEET_DESKTOP_QUERY } from '@/components/ui/responsive-sheet'
import { SiriOrb } from '@/components/ui/siri-orb'
import { Tip } from '@/components/ui/tooltip'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { useAddMoney } from '@/features/money/add-money'
import { firstNameOf } from '@/lib/account'
import { ApiError } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { API_ORIGIN } from '@/lib/config'
import { type AskHelpTopic, type AskReply, useAsk, useHistory, usePortfolio } from '@/lib/queries'
import { ROUTES, settingsRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { useShell } from './shell-state'

type Turn =
  | { id: number; who: 'you'; text: string }
  | { id: number; who: 'soba'; reply: AskReply }
  | { id: number; who: 'soba'; pending: true }
  | { id: number; who: 'soba'; receipt: TradeReceipt }

interface Suggestion {
  text: string
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
}

const SUGGESTIONS_ME: Suggestion[] = [
  { text: 'How am I doing today?', icon: TrendingUp },
  { text: 'How much can I trade?', icon: Wallet },
  { text: 'Which position is closest to liquidation?', icon: ShieldAlert },
  { text: 'What’s ETH at?', icon: CircleDollarSign },
]
/** Where "how do I…" goes next on the website (the words come from the server, the same as the lens). */
const HELP_NEXT: Partial<Record<AskHelpTopic, { label: string; href: string }>> = {
  glasses: { label: 'Link glasses', href: ROUTES.link },
  telegram: { label: 'Telegram settings', href: settingsRoute('telegram') },
  shortcuts: { label: 'Open Automate', href: ROUTES.automate },
  calls: { label: 'Callers', href: `${ROUTES.automate}?tab=callers` },
}
/** Longest clip the website records; nobody asks for longer. */
const MAX_CLIP_MS = 20_000
/** The composer's text box, focused on open and after New chat. */
const COMPOSER_ID = 'ask-composer'
/** Bars in the recording meter. */
const METER_BARS = 32

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/**
 * The last 24 hours (Outcrowd's "AI Summary" card): four numbers computed here
 * from real data, so the reader never does sums.
 */
function Summary({ portfolio }: { portfolio: Portfolio | undefined }) {
  const { source } = useShell()
  const history = useHistory(source, '1d')
  if (!portfolio || portfolio.connections.length === 0) return null
  const positions = portfolio.connections.flatMap((c) => c.positions)
  const nearest = positions
    .filter((p) => p.liquidationDistancePct !== null)
    .sort((a, b) => (a.liquidationDistancePct ?? 0) - (b.liquidationDistancePct ?? 0))[0]
  const day = Date.now() + 24 * 3_600_000
  const ending = portfolio.connections
    .flatMap((c) => c.predictions)
    .filter((b) => b.endsAt !== null && b.endsAt > Date.now() && b.endsAt < day).length
  const tiles = [
    { label: 'Last 24 hours', value: <Change value={history.data?.change.usd ?? null} kind="usd" /> },
    { label: 'Open PnL', value: <Money value={portfolio.totals.pnlUsd} signed tone /> },
    {
      label: 'Nearest liquidation',
      value: nearest ? (
        <span className={cn('num', (nearest.liquidationDistancePct ?? 100) < 10 ? 'text-down' : 'text-ink')}>
          {nearest.symbol} {nearest.liquidationDistancePct?.toFixed(1)}%
        </span>
      ) : (
        <span className="text-muted-ink">None</span>
      ),
    },
    { label: 'Bets ending today', value: <span className="num text-ink">{ending}</span> },
  ]
  return (
    <section
      aria-label="Your last 24 hours"
      className="rounded-xl bg-raised p-3 ring-1 ring-hairline ring-inset"
    >
      <p className="mb-2.5 flex items-center gap-2 px-0.5 text-sm font-medium text-ink">
        <SiriOrb size={14} />
        Summary
        <span className="ml-auto text-xs font-normal text-muted-ink">{MODE_NAME[portfolio.mode]}</span>
      </p>
      <dl className="grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <div
            key={t.label}
            className="rounded-lg bg-surface px-3 py-2.5 shadow-xs ring-1 ring-hairline ring-inset"
          >
            <dd className="text-lg font-semibold">{t.value}</dd>
            <dt className="mt-0.5 text-xs text-muted-ink">{t.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  )
}

/**
 * Push-to-talk with the browser's mic, plus the real input level for the
 * meter (Web Audio analyser), so the bars move with your voice.
 */
function useRecorder(onClip: (clip: Blob) => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>(() => Array(METER_BARS).fill(0))
  const recorder = useRef<MediaRecorder | null>(null)
  const cleanup = useRef<() => void>(() => {})
  const supported =
    typeof window !== 'undefined' && 'MediaRecorder' in window && Boolean(navigator.mediaDevices)

  const start = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const chunks: Blob[] = []
    const r = new MediaRecorder(stream)

    const audio = new AudioContext()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 128
    audio.createMediaStreamSource(stream).connect(analyser)
    const bins = new Uint8Array(analyser.frequencyBinCount)
    let frame = 0
    const tick = () => {
      analyser.getByteFrequencyData(bins)
      const step = Math.max(1, Math.floor(bins.length / METER_BARS))
      setLevels(Array.from({ length: METER_BARS }, (_, i) => (bins[i * step] ?? 0) / 255))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const startedAt = Date.now()
    const clock = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250)
    const limit = setTimeout(() => r.state === 'recording' && r.stop(), MAX_CLIP_MS)

    cleanup.current = () => {
      cancelAnimationFrame(frame)
      clearInterval(clock)
      clearTimeout(limit)
      void audio.close()
      for (const track of stream.getTracks()) track.stop()
    }
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = () => {
      cleanup.current()
      setRecording(false)
      setSeconds(0)
      setLevels(Array(METER_BARS).fill(0))
      if (chunks.length) onClip(new Blob(chunks, { type: r.mimeType || 'audio/webm' }))
    }
    recorder.current = r
    r.start()
    setRecording(true)
  }
  const stop = () => recorder.current?.state === 'recording' && recorder.current.stop()
  /** Stop without sending (the conversation was cleared or the panel closed). */
  const discard = () => {
    const r = recorder.current
    if (r?.state === 'recording') {
      r.ondataavailable = null
      r.onstop = () => {
        cleanup.current()
        setRecording(false)
        setSeconds(0)
      }
      r.stop()
    }
  }
  useEffect(() => () => cleanup.current(), [])
  return { supported, recording, seconds, levels, start, stop, discard }
}

/** "New chat" (AI Chat Card's reset): clears the conversation, with a spin. */
function NewChatButton({ disabled, onClear }: { disabled: boolean; onClear: () => void }) {
  const [spins, setSpins] = useState(0)
  return (
    <Tip label="New chat">
      <Button
        variant="ghost"
        size="sm"
        icon
        aria-label="Clear conversation"
        disabled={disabled}
        onClick={() => {
          setSpins((n) => n + 1)
          onClear()
        }}
      >
        <motion.span
          className="flex"
          animate={{ rotate: spins * 360 }}
          transition={{ type: 'spring', bounce: 0.2, duration: 0.7 }}
        >
          <RefreshCw className="size-4" aria-hidden />
        </motion.span>
      </Button>
    </Tip>
  )
}

/** Sōba's side of the conversation: its orb, then the words or the card. */
function FromSoba({ children, thinking = false }: { children: ReactNode; thinking?: boolean }) {
  return (
    <div className="flex max-w-full items-start gap-2.5">
      <SiriOrb size={22} speed={thinking ? 3 : 20} className="mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** The orb listens: it swells with the voice the mic hears (the recorder's own levels). */
function ListeningOrb({ levels, size }: { levels: number[]; size: number }) {
  const level = levels.reduce((sum, v) => sum + v, 0) / Math.max(1, levels.length)
  return (
    <motion.span
      className="relative flex"
      animate={{ scale: 1 + Math.min(1, level * 2.2) * 0.35 }}
      transition={{ type: 'spring', stiffness: 320, damping: 18, mass: 0.4 }}
    >
      <SiriOrb size={size} speed={4} className="drop-shadow-xl" />
    </motion.span>
  )
}

/** One step from an answer: Add money on the app it was about, or the help's own page. */
function AnswerNext({ reply, onGo }: { reply: Extract<AskReply, { kind: 'answer' }>; onGo: () => void }) {
  const addMoney = useAddMoney()
  const connect = useConnectDialog()
  const help = reply.help ? HELP_NEXT[reply.help] : undefined
  if (reply.topic === 'money' && reply.connectionId && addMoney) {
    const id = reply.connectionId
    return (
      <Button variant="soft" size="sm" className="mt-2" onClick={() => addMoney(id)}>
        Add money
      </Button>
    )
  }
  if (reply.topic === 'help' && reply.help === 'connect')
    return (
      <Button
        variant="soft"
        size="sm"
        className="mt-2"
        onClick={() => {
          onGo()
          connect()
        }}
      >
        Connect an app
      </Button>
    )
  if (reply.topic === 'help' && help)
    return (
      <Link href={help.href} onClick={onGo} className={buttonClasses('soft', 'sm', 'mt-2')}>
        {help.label}
      </Link>
    )
  return null
}

/**
 * Ask Sōba: the same brain as the glasses' voice. Built from 21st.dev parts:
 * Siri Orb (its face), AI Chat Card (New chat), Claude-style Chat Input (the
 * greeting and suggestion chips) and AI Prompt Box (the composer with voice);
 * laid out as Outcrowd's docked assistant. Questions get an answer; trades,
 * alerts and sends get the lens's read-back and run only on Confirm.
 */
export function AskPanel() {
  const { askOpen, closeAsk, takePendingQuestion, source } = useShell()
  const { data: session } = authClient.useSession()
  const portfolio = usePortfolio(source)
  const ask = useAsk()
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const nextId = useRef(0)
  const end = useRef<HTMLDivElement>(null)
  const id = () => ++nextId.current
  /** Type straight away: on open, and after New chat. */
  const focusComposer = () => requestAnimationFrame(() => document.getElementById(COMPOSER_ID)?.focus())
  const firstName = useMemo(() => firstNameOf(session?.user), [session])

  const push = (turn: Turn) => setTurns((t) => [...t.filter((x) => !('pending' in x)), turn])
  const send = (question: string) => {
    const q = question.trim()
    if (!q || ask.isPending) return
    setError(null)
    setText('')
    setTurns((t) => [...t, { id: id(), who: 'you', text: q }, { id: id(), who: 'soba', pending: true }])
    ask.mutate(q, {
      onSuccess: (reply) => push({ id: id(), who: 'soba', reply }),
      onError: (err) => {
        setTurns((t) => t.filter((x) => !('pending' in x)))
        setError(err instanceof ApiError ? err.message : 'Couldn’t ask right now.')
      },
    })
  }
  const recorder = useRecorder(async (clip) => {
    setError(null)
    setTurns((t) => [...t, { id: id(), who: 'soba', pending: true }])
    try {
      const res = await fetch(`${API_ORIGIN}/api/ask/voice`, {
        method: 'POST',
        credentials: 'include',
        body: clip,
      })
      const data = (await res.json()) as { heard?: string; reply?: AskReply; error?: string }
      if (!res.ok || !data.reply) throw new ApiError(data.error ?? 'Couldn’t hear that.')
      setTurns((t) => [
        ...t.filter((x) => !('pending' in x)),
        ...(data.heard ? [{ id: id(), who: 'you' as const, text: data.heard }] : []),
        { id: id(), who: 'soba' as const, reply: data.reply! },
      ])
    } catch (err) {
      setTurns((t) => t.filter((x) => !('pending' in x)))
      setError(err instanceof ApiError ? err.message : 'Couldn’t hear that. Try typing it.')
    }
  })
  const clear = () => {
    recorder.discard()
    ask.reset()
    setTurns([])
    setText('')
    setError(null)
    focusComposer()
  }

  // A question handed over from elsewhere (the command menu, a chip on a page).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once each time the panel opens
  useEffect(() => {
    if (!askOpen) {
      recorder.discard()
      return
    }
    const q = takePendingQuestion()
    if (q) send(q)
    // Desktop only: on phones the keyboard would cover the greeting.
    else if (window.matchMedia(SHEET_DESKTOP_QUERY).matches) focusComposer()
  }, [askOpen])

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll each time a turn is added
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [turns.length])

  const suggestions = SUGGESTIONS_ME
  const voice = source === 'me' && recorder.supported
  const hasText = text.trim().length > 0
  const empty = turns.length === 0
  const waiting = ask.isPending || turns.some((t) => 'pending' in t)

  return (
    <ResponsiveSheet
      open={askOpen}
      onOpenChange={(open) => (open ? undefined : closeAsk())}
      title="Ask Sōba"
      description={'The same brain as your glasses'}
      icon={<SiriOrb size={32} />}
      actions={<NewChatButton disabled={empty && !error && !hasText} onClear={clear} />}
      width="md"
      className="flex flex-col gap-5"
      footer={
        <PromptInput
          value={text}
          onValueChange={setText}
          onSubmit={() => send(text)}
          active={recorder.recording}
        >
          {recorder.recording ? (
            <VoiceRecorder seconds={recorder.seconds} levels={recorder.levels} />
          ) : (
            <PromptInputTextarea
              id={COMPOSER_ID}
              aria-label="Ask Sōba"
              placeholder={'Ask about your money, or say what to do'}
              maxLength={300}
              autoComplete="off"
            />
          )}
          <PromptInputActions className="justify-between px-1.5 pt-1">
            <p className="truncate text-2xs text-faint max-sm:hidden">
              {recorder.recording
                ? 'Listening · tap stop to send'
                : 'Enter to send · Shift+Enter for a new line'}
            </p>
            <PromptInputAction
              tooltip={recorder.recording ? 'Stop and send' : hasText || !voice ? 'Send' : 'Ask by voice'}
            >
              <Button
                variant={recorder.recording ? 'danger' : hasText || !voice ? 'primary' : 'secondary'}
                size="sm"
                icon
                className="ml-auto rounded-full"
                aria-label={
                  recorder.recording ? 'Stop and send' : hasText || !voice ? 'Send' : 'Ask by voice'
                }
                aria-pressed={voice && !hasText ? recorder.recording : undefined}
                disabled={waiting && !recorder.recording ? true : !hasText && !voice}
                onClick={() => {
                  if (recorder.recording) recorder.stop()
                  else if (hasText) send(text)
                  else if (voice)
                    void recorder.start().catch(() => setError('The microphone isn’t allowed. Type instead.'))
                }}
              >
                {recorder.recording ? (
                  <Square className="size-3.5 fill-current" aria-hidden />
                ) : hasText || !voice ? (
                  <ArrowUp className="size-4" aria-hidden />
                ) : (
                  <Mic className="size-4" aria-hidden />
                )}
              </Button>
            </PromptInputAction>
          </PromptInputActions>
        </PromptInput>
      }
    >
      {empty && (
        <div className="flex flex-col items-center pt-2 text-center">
          <div className="relative grid size-36 place-items-center">
            <span aria-hidden className="absolute inset-0 rounded-full ring-1 ring-hairline ring-inset" />
            <span
              aria-hidden
              className="absolute inset-5 rounded-full bg-raised ring-1 ring-hairline ring-inset"
            />
            {recorder.recording ? (
              <ListeningOrb levels={recorder.levels} size={72} />
            ) : (
              <SiriOrb size={72} className="relative drop-shadow-xl" />
            )}
          </div>
          <p className="mt-3 text-md text-muted-ink">
            {greeting()}, {firstName}
          </p>
          <p className="mt-0.5 text-2xl font-semibold tracking-[-0.02em] text-ink">
            What do you want to know?
          </p>
        </div>
      )}

      {empty && <Summary portfolio={portfolio.data} />}

      {empty && (
        <ul aria-label="Suggestions" className="flex flex-wrap justify-center gap-2">
          {suggestions.map((s) => (
            <li key={s.text}>
              <button
                type="button"
                onClick={() => send(s.text)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-body ring-1 ring-rule ring-inset transition-colors duration-150 hover:bg-control hover:text-ink"
              >
                <s.icon className="size-4 text-muted-ink" aria-hidden />
                {s.text}
              </button>
            </li>
          ))}
        </ul>
      )}

      {!empty && (
        <div aria-live="polite" className="flex flex-col gap-4">
          {turns.map((turn) =>
            turn.who === 'you' ? (
              <p
                key={turn.id}
                className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-control px-3.5 py-2 text-md text-ink"
              >
                {turn.text}
              </p>
            ) : 'pending' in turn ? (
              <FromSoba key={turn.id} thinking>
                <p className="pt-0.5 text-sm text-muted-ink">Working it out…</p>
              </FromSoba>
            ) : 'receipt' in turn ? (
              <FromSoba key={turn.id}>
                <MoneyResult receipt={turn.receipt} />
              </FromSoba>
            ) : turn.reply.kind === 'ticket' ? (
              <FromSoba key={turn.id}>
                <TicketCard
                  ticket={turn.reply.ticket}
                  // The result takes the card's place, as on the trade ticket: nothing left to confirm twice.
                  onDone={(receipt) =>
                    setTurns((t) => t.map((x) => (x.id === turn.id ? { id: x.id, who: 'soba', receipt } : x)))
                  }
                />
              </FromSoba>
            ) : (
              <FromSoba key={turn.id}>
                <div className={cn(turn.reply.kind === 'refuse' && 'rounded-lg bg-warn-soft px-3 py-2')}>
                  {turn.reply.lines.map((line, i) => (
                    <p
                      key={line}
                      className={cn(
                        'num',
                        i === 0 ? 'text-md font-medium text-ink' : 'mt-0.5 text-sm text-body',
                      )}
                    >
                      {line}
                    </p>
                  ))}
                </div>
                {turn.reply.kind === 'answer' && <AnswerNext reply={turn.reply} onGo={closeAsk} />}
              </FromSoba>
            ),
          )}
          {recorder.recording && (
            <div className="flex items-center gap-2.5">
              <ListeningOrb levels={recorder.levels} size={22} />
              <p className="text-sm text-muted-ink">Listening…</p>
            </div>
          )}
          <div ref={end} />
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-lg bg-down-soft px-3 py-2 text-sm text-down"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden /> {error}
        </p>
      )}
    </ResponsiveSheet>
  )
}
