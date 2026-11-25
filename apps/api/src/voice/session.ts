import { type Card, type CardLine, type ServerMessage, VOICE } from '@soba/core'
import { formatUsdPrice, signedPct } from '../cards/numbers'
import type { GlassesSink, UserLive } from '../live/user-live'
import { coins } from '../market/coins'
import { intentAvailable, readIntent } from './intent'
import { openTranscriber, speechAvailable, type Transcriber } from './stt'
import { resolveIntent, type VoiceOutcome, type VoiceWorld, voiceCard } from './world'

/**
 * One pair of glasses' spoken commands, one at a time: listen (the words show
 * on the lens as they come), then on release read them with OpenAI, check
 * them, and leave the answer or the read-back on the lens. A tap on that
 * read-back is the only thing that ever sends.
 */

/** Spoken commands on the public demo, across everyone, per hour (each costs speech and reading time). */
const DEMO_PER_HOUR = 200
const demoRecent: number[] = []

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Keeps the newest part of the caption, from a word boundary. */
function tail(text: string, max = VOICE.captionChars * 2): string {
  if (text.length <= max) return text
  const cut = text.slice(-max)
  const space = cut.indexOf(' ')
  return space > 0 ? cut.slice(space + 1) : cut
}

/** Drops timestamps older than `windowMs`; true when fewer than `limit` remain (and records this one). */
function allow(list: number[], limit: number, windowMs: number, now = Date.now()): boolean {
  while (list.length && now - list[0]! > windowMs) list.shift()
  if (list.length >= limit) return false
  list.push(now)
  return true
}

export interface VoiceTarget {
  engine: UserLive
  sink: GlassesSink
  demo: boolean
}

export class VoiceSession {
  private phase: 'idle' | 'listening' | 'thinking' = 'idle'
  /** Bumped on every start and cancel: a late answer to an old command is dropped. */
  private run = 0
  private transcriber: Transcriber | null = null
  private world: VoiceWorld | null = null
  private limitTimer: ReturnType<typeof setTimeout> | null = null
  private captionTimer: ReturnType<typeof setTimeout> | null = null
  private caption = ''
  private sentCaption = ''
  private readonly recent: number[] = []

  constructor(
    private readonly deps: {
      send: (message: ServerMessage) => void
      /** The account these glasses show (their own, or the public demo), or null when not linked. */
      target: () => VoiceTarget | null
    },
  ) {}

  /** The mic opened (hold, or "Speak a command"). */
  start(): void {
    if (this.phase !== 'idle') this.reset()
    const run = ++this.run
    const target = this.deps.target()
    const refused = this.refusal(target)
    if (refused || !target) {
      this.leave(refused ?? [])
      return
    }
    this.world = target.engine.voiceWorld(target.sink)
    this.phase = 'listening'
    this.caption = ''
    this.sentCaption = ''
    this.transcriber = openTranscriber({
      keyterms: this.world.keyterms,
      onText: (text) => {
        if (run === this.run && this.phase === 'listening') this.setCaption(text)
      },
      onError: (message) => {
        if (run !== this.run || this.phase !== 'listening') return
        this.reset()
        this.leave([message, 'Hold the temple and try again'])
      },
    })
    this.deps.send({ t: 'voice', state: 'listening' })
    this.limitTimer = setTimeout(() => void this.stop(), VOICE.maxListenMs)
  }

  /** Why a command can't start now, in two lines for the lens, or null when it can. */
  private refusal(target: VoiceTarget | null): string[] | null {
    if (!target) return ['Link your glasses first', 'Then hold the temple to talk']
    if (!speechAvailable() || !intentAvailable())
      return ['Voice isn’t set up yet', 'Its keys go on the server']
    if (!allow(this.recent, VOICE.perMinute, MINUTE)) return ['That’s a lot in a minute', 'Try again shortly']
    if (target.demo && !allow(demoRecent, DEMO_PER_HOUR, HOUR)) {
      return ['The demo is busy', 'Link your own to keep talking']
    }
    return null
  }

  /** One frame of mic audio (16 kHz mono 16-bit PCM). */
  audio(data: ArrayBuffer): void {
    if (this.phase !== 'listening' || !this.transcriber) return
    if (data.byteLength === 0 || data.byteLength > VOICE.maxFrameBytes || data.byteLength % 2 !== 0) return
    this.transcriber.push(Buffer.from(data))
  }

  /** The mic closed: work out what was said and leave the answer or the read-back on the lens. */
  async stop(): Promise<void> {
    if (this.phase !== 'listening' || !this.transcriber) return
    const run = this.run
    const transcriber = this.transcriber
    this.clearTimers()
    this.phase = 'thinking'
    this.deps.send({ t: 'voice', state: 'thinking', text: tail(this.caption) })
    const heard = (await transcriber.finish()).trim()
    this.transcriber = null
    if (run !== this.run) return
    if (!heard) {
      this.phase = 'idle'
      this.leave(['Didn’t catch that', 'Hold the temple while you speak'])
      return
    }
    this.deps.send({ t: 'voice', state: 'thinking', text: tail(heard) })

    // Fresh numbers for the reading: prices move while someone talks.
    const target = this.deps.target()
    const world = target ? target.engine.voiceWorld(target.sink) : this.world
    if (!target || !world) {
      this.phase = 'idle'
      this.leave(['Link your glasses first'], heard)
      return
    }
    const [read] = await Promise.all([readIntent(heard, world.snapshot), coins.ready().catch(() => {})])
    if (run !== this.run) return
    this.phase = 'idle'
    if (read.ok)
      this.show(
        resolveIntent(read.intent, world, (symbol) => coins.quote(symbol).price),
        heard,
        target,
      )
    else this.leave([read.reason], heard)
  }

  /** Double-tap while listening or thinking: nothing is sent, nothing is left on the lens. */
  cancel(): void {
    const wasActive = this.phase !== 'idle'
    this.reset()
    if (wasActive) this.deps.send({ t: 'voice', state: 'off' })
  }

  /** The glasses went away or changed account. */
  close(): void {
    this.reset()
  }

  private show(outcome: VoiceOutcome, heard: string, target: VoiceTarget): void {
    switch (outcome.kind) {
      case 'answer':
        this.leave(outcome.lines, heard, 'answer')
        return
      case 'refuse':
        this.leave(outcome.lines, heard)
        return
      case 'price': {
        const { price, change24h } = coins.quote(outcome.symbol)
        if (price === null) {
          this.leave([`No price for ${outcome.symbol}`, 'Sōba reads Hyperliquid prices'], heard)
          return
        }
        const change = change24h === null ? 'Hyperliquid mid' : `${signedPct(change24h * 100)} today`
        this.leave([`${outcome.symbol} ${formatUsdPrice(price)}`, change], heard, 'answer')
        return
      }
      case 'ticket': {
        const actionId = target.engine.holdVoiceTicket(outcome.ticket, heard)
        // The read-back says what was heard too, so a misheard word is caught before the tap.
        const confirm: CardLine[] = [
          ...outcome.confirm.slice(0, 3),
          { text: `"${clip(heard)}"`, tone: 'dim' },
        ]
        const card = voiceCard({
          id: `voice-${Date.now()}`,
          title: outcome.title,
          mode: outcome.mode,
          lines: outcome.confirm,
          heard,
          action: { id: actionId, label: outcome.label, confirm },
        })
        this.deps.send({ t: 'interrupt', card, open: actionId, voice: true })
        return
      }
    }
  }

  /** Leave a plain card on the lens (an answer, or why not), which also ends the voice screen. */
  private leave(lines: string[], heard?: string, kind: 'answer' | 'reason' = 'reason'): void {
    const body: CardLine[] = lines.slice(0, 2).map((text, i) => ({
      text,
      tone: i === 0 ? 'bright' : kind === 'answer' ? 'normal' : 'dim',
    }))
    const card: Card = voiceCard({ id: `voice-${Date.now()}`, lines: body, heard: heard ?? '' })
    this.deps.send({ t: 'interrupt', card, voice: true })
  }

  private setCaption(text: string): void {
    this.caption = text
    if (this.captionTimer) return
    this.captionTimer = setTimeout(() => {
      this.captionTimer = null
      if (this.phase !== 'listening' || this.caption === this.sentCaption) return
      this.sentCaption = this.caption
      this.deps.send({ t: 'voice', state: 'listening', text: tail(this.caption) })
    }, VOICE.captionEveryMs)
  }

  private clearTimers(): void {
    if (this.limitTimer) clearTimeout(this.limitTimer)
    if (this.captionTimer) clearTimeout(this.captionTimer)
    this.limitTimer = null
    this.captionTimer = null
  }

  private reset(): void {
    this.run += 1
    this.clearTimers()
    this.transcriber?.abort()
    this.transcriber = null
    this.phase = 'idle'
  }
}

const clip = (text: string, max = 44) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)
