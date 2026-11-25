import {
  type Card,
  type ClientMessage,
  ClientMessageSchema,
  type GlassView,
  MENU,
  type ServerMessage,
} from '@soba/core'
import type { WSContext } from 'hono/ws'
import { auth } from '../auth'
import { clockTime } from '../cards/alerts'
import { type DeckUser, receiptCard } from '../cards/deck'
import { DEMO_EXIT_ACTION, SETUP_DEMO_ACTION, setupCard } from '../cards/setup'
import { DEMO_USER_ID } from '../demo/constants'
import { env } from '../env'
import { touchGlasses } from '../glasses/repo'
import { type GlassesPrefs, type GlassesSink, liveFor, type UserLive } from '../live/user-live'
import { getViewMode, setViewMode } from '../settings'
import { displayName } from '../users'
import { VoiceSession } from '../voice/session'
import { hub } from './hub'
import { type PairingCode, pollPairing, sessionFromToken, startPairing } from './pairing'

type Session = NonNullable<Awaited<ReturnType<typeof sessionFromToken>>>

/** How long the "Unlinked" receipt stays before the fresh pairing code appears. */
const UNLINK_RECEIPT_MS = 2_500

/** Open glasses by their session, so the website can see which pair is on and unlink one. */
const openGlasses = new Map<string, GlassesConnection>()

export function isGlassesOnline(sessionId: string): boolean {
  return openGlasses.has(sessionId)
}

/** The website unlinked this pair: if it is on, it shows a fresh pairing code. */
export function kickGlasses(sessionId: string): void {
  void openGlasses.get(sessionId)?.unlinkedElsewhere()
}

/**
 * One instance per open plugin socket. The plugin renders what we send and
 * tells us what the user did; everything stateful lives here on the server.
 */
export class GlassesConnection implements GlassesSink {
  private session: Session | null = null
  private live: UserLive | null = null
  private token: string | null = null
  private pairing: PairingCode | null = null
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false
  private deckVersion = 0
  /** Watching the public demo (not linked): the demo engine's read-only deck. */
  private demo: UserLive | null = null
  /** The phone's time zone, from hello: clock times on the lens are the wearer's. */
  private timeZone: string | undefined
  /** Hold to talk: one spoken command at a time, on whichever account the lens shows. */
  private readonly voice = new VoiceSession({
    send: (message) => this.send(message),
    target: () => {
      if (this.session && this.live) return { engine: this.live, sink: this, demo: false }
      if (this.demo) return { engine: this.demo, sink: this, demo: true }
      return null
    },
  })

  constructor(private readonly ws: WSContext) {}

  onMessage(raw: unknown): void {
    // Binary frames are mic audio for the spoken command in progress.
    if (raw instanceof ArrayBuffer) {
      this.voice.audio(raw)
      return
    }
    if (typeof raw !== 'string') return
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch {
      this.send({ t: 'error', code: 'bad_json', message: 'Message was not JSON.' })
      return
    }
    const parsed = ClientMessageSchema.safeParse(json)
    if (!parsed.success) {
      this.send({ t: 'error', code: 'bad_message', message: 'Unknown message shape.' })
      return
    }
    void this.handle(parsed.data).catch((error) => {
      console.error('[gateway] handler failed', error)
      this.send({ t: 'error', code: 'server_error', message: 'Something went wrong. Retrying.' })
    })
  }

  onClose(): void {
    this.closed = true
    this.voice.close()
    this.stopPolling()
    this.leaveDemo()
    void this.setSession(null, null)
  }

  /**
   * The public demo on the lens: the shared demo engine's read-only deck. The
   * pairing code stops (the demo's last card leads back to it). The plugin
   * remembers it, so the demo comes back after a restart.
   */
  private async enterDemo(): Promise<void> {
    this.stopPolling()
    this.pairing = null
    if (this.demo) return
    this.send({ t: 'demo', on: true })
    this.demo = liveFor(DEMO_USER_ID)
    await this.demo.attach(this)
  }

  /** Menu → Switch Live / Practice: the glasses and the website follow together. */
  private async switchMode(): Promise<void> {
    if (!this.session || !this.live) return
    const userId = this.session.user.id
    const next = (await getViewMode(userId)) === 'live' ? 'test' : 'live'
    await setViewMode(userId, next)
    await this.live.modeChanged()
  }

  /** Menu → Mute alerts, or the phone page's switch: a receipt on the lens says until when. */
  private async muteFromGlasses(on: boolean): Promise<void> {
    if (!this.session || !this.live) return
    const until = await this.live.mute(on)
    this.pushInterrupt(
      receiptCard({
        title: 'Alerts',
        lines:
          until === null
            ? ['Alerts are on', 'They show on the lens again']
            : [`Muted till ${clockTime(until, this.timeZone)}`, 'They still land in Activity'],
        ok: true,
      }),
    )
  }

  private leaveDemo(): void {
    if (this.demo) this.voice.close()
    this.demo?.detach(this)
    this.demo = null
  }

  private async handle(message: ClientMessage): Promise<void> {
    switch (message.t) {
      case 'hello':
        this.timeZone = message.timeZone
        await this.onHello(message.token, message.demo === true)
        return
      case 'ping':
        this.send({ t: 'pong', at: message.at })
        return
      case 'view':
        this.onView(message.view)
        return
      case 'act':
        await this.onAct(message.cardId, message.actionId, message.requestId)
        return
      case 'menu':
        if (message.itemId === MENU.refresh) this.sendLinkedDeck()
        else if (message.itemId === MENU.switchMode) await this.switchMode()
        else if (message.itemId === MENU.muteAlerts) await this.muteFromGlasses(true)
        return
      case 'mute':
        await this.muteFromGlasses(message.on)
        return
      case 'gesture':
        // Navigation stays on the plugin; push-to-talk arrives as `voice`.
        return
      case 'voice':
        if (message.on) this.voice.start()
        else await this.voice.stop()
        return
      case 'voiceCancel':
        this.voice.cancel()
        return
      case 'mic':
        await this.live?.setMic(message.source)
        return
    }
  }

  private async onHello(token: string | undefined, demo: boolean): Promise<void> {
    if (token) {
      const session = await sessionFromToken(token)
      if (session) {
        // Every reconnect says who these glasses belong to (the phone page shows it), not only a fresh link.
        this.send({ t: 'session', token, name: displayName(session.user) })
        await this.setSession(session, token)
        return
      }
    }
    if (demo) {
      await this.enterDemo()
      return
    }
    await this.beginPairing()
  }

  private onView(view: GlassView): void {
    // The demo is shared by everyone; one visitor's lens isn't anyone else's business.
    if (this.session) hub.publishView(this.session.user.id, view)
  }

  private async onAct(cardId: string, actionId: string, requestId: string): Promise<void> {
    if (actionId === SETUP_DEMO_ACTION && !this.session) {
      this.finish(requestId, true, 'Live demo', ['Real public accounts', 'Read-only: look around'])
      await this.enterDemo()
      return
    }
    if (actionId === DEMO_EXIT_ACTION && this.demo) {
      this.leaveDemo()
      this.send({ t: 'demo', on: false })
      this.finish(requestId, true, 'Link your own', ['Getting your code…'])
      await this.beginPairing()
      return
    }
    if (this.demo) {
      const { result, title } = await this.demo.execute(actionId)
      this.finish(requestId, result.ok, title, [result.headline, result.detail ?? ''].filter(Boolean))
      return
    }
    if (!this.session) {
      this.finish(requestId, false, 'Not linked', ['Link these glasses first'])
      return
    }
    switch (actionId) {
      case 'device.unlink':
        await this.unlink(requestId)
        return
      default: {
        if (!this.live) {
          this.finish(requestId, false, "Couldn't do that", ['That action is no longer available'])
          return
        }
        const { result, title } = await this.live.execute(actionId, this.timeZone)
        if (!result.ok) console.warn(`[gateway] action ${actionId} on ${cardId} failed: ${result.headline}`)
        this.finish(requestId, result.ok, title, [result.headline, result.detail ?? ''].filter(Boolean))
      }
    }
  }

  private async unlink(requestId: string): Promise<void> {
    const token = this.token
    if (token) {
      await auth.api.revokeSession({
        body: { token },
        headers: new Headers({ Authorization: `Bearer ${token}` }),
      })
    }
    await this.setSession(null, null)
    this.finish(requestId, true, 'These glasses', ['Unlinked', 'Your accounts are untouched'])
    this.send({ t: 'unlinked' })
    setTimeout(() => {
      if (!this.closed) void this.beginPairing()
    }, UNLINK_RECEIPT_MS)
  }

  private finish(requestId: string, ok: boolean, title: string, lines: string[]): void {
    this.send({
      t: 'actStatus',
      requestId,
      status: ok ? 'done' : 'failed',
      card: receiptCard({ title, lines, ok }),
    })
  }

  deckUser(): DeckUser | null {
    if (this.demo && !this.session) return { firstName: 'there', email: '', linkedSince: new Date() }
    if (!this.session) return null
    return {
      firstName: displayName(this.session.user),
      email: this.session.user.email.endsWith('.invalid') ? 'your Telegram' : this.session.user.email,
      linkedSince: new Date(this.session.session.createdAt),
      timeZone: this.timeZone,
    }
  }

  /** GlassesSink: the user's live state pushes a fresh deck here. */
  pushInterrupt(card: Card): void {
    this.send({ t: 'interrupt', card })
  }

  /** GlassesSink: alert settings and mute, for the phone page. */
  pushPrefs(prefs: GlassesPrefs): void {
    this.send({ t: 'prefs', ...prefs })
  }

  pushDeck(cards: Card[]): void {
    if (cards.length) this.sendDeck(cards)
    this.sendApps()
  }

  private lastApps = ''

  /** The phone page lists the connected apps and their health; sent only when it changes. */
  private sendApps(): void {
    const live = this.live ?? this.demo
    if (!live) return
    const portfolio = live.portfolio()
    const message = {
      t: 'apps' as const,
      mode: portfolio.mode,
      apps: portfolio.connections.map((c) => ({
        venue: c.venue,
        health: c.health,
        // Rounded, so a ticking price doesn't resend the list every push.
        valueUsd: c.valueUsd === null ? null : Math.round(c.valueUsd),
      })),
    }
    const key = JSON.stringify(message)
    if (key === this.lastApps) return
    this.lastApps = key
    this.send(message)
  }

  private sendLinkedDeck(): void {
    const live = this.live ?? this.demo
    if (live) this.pushDeck(live.deckFor(this))
  }

  /** Unlinked from the website: forget the token, say so, then show a fresh code. */
  async unlinkedElsewhere(): Promise<void> {
    await this.setSession(null, null)
    this.send({ t: 'unlinked' })
    this.sendDeck([receiptCard({ title: 'These glasses', lines: ['Unlinked from the website'], ok: true })])
    setTimeout(() => {
      if (!this.closed) void this.beginPairing()
    }, UNLINK_RECEIPT_MS)
  }

  private async setSession(session: Session | null, token: string | null): Promise<void> {
    if (this.session && openGlasses.get(this.session.session.id) === this)
      openGlasses.delete(this.session.session.id)
    if (session) {
      openGlasses.set(session.session.id, this)
      void touchGlasses(session.session.id, session.user.id).catch((error) =>
        console.warn(`[gateway] couldn't record glasses: ${String(error).slice(0, 100)}`),
      )
    }
    const before = this.session?.user.id
    if (before && before !== session?.user.id) {
      this.voice.close()
      this.live?.detach(this)
      this.live = null
      hub.glassesOffline(before)
    }
    this.session = session
    this.token = token
    if (session && this.demo) {
      this.leaveDemo()
      this.send({ t: 'demo', on: false })
    }
    if (session && before !== session.user.id) {
      hub.glassesOnline(session.user.id)
      const live = liveFor(session.user.id)
      this.live = live
      await live.attach(this)
      // The glasses may have gone (or switched account) while attaching.
      if (this.live === live) this.pushPrefs(live.currentPrefs())
    }
  }

  private async beginPairing(): Promise<void> {
    this.stopPolling()
    this.sendDeck([setupCard({ displayHost: env.WEB_DISPLAY_HOST })])
    const code = await startPairing()
    if (this.closed) return
    this.pairing = code
    this.send({ t: 'pair', userCode: code.userCode, verifyUrl: code.verifyUrl, expiresAt: code.expiresAt })
    this.sendDeck([setupCard({ displayHost: env.WEB_DISPLAY_HOST, userCode: code.userCode })])
    this.schedulePoll(code.intervalMs)
  }

  private schedulePoll(delayMs: number): void {
    this.pollTimer = setTimeout(() => void this.poll(delayMs), delayMs)
  }

  private async poll(intervalMs: number): Promise<void> {
    const code = this.pairing
    if (!code || this.closed) return
    const result = await pollPairing(code.deviceCode)
    if (this.closed) return
    switch (result.status) {
      case 'pending':
        this.schedulePoll(intervalMs)
        return
      case 'slow_down':
        this.schedulePoll(intervalMs + 5_000)
        return
      case 'approved': {
        this.pairing = null
        const session = await sessionFromToken(result.token)
        if (!session) {
          await this.beginPairing()
          return
        }
        this.send({ t: 'session', token: result.token, name: displayName(session.user) })
        await this.setSession(session, result.token)
        return
      }
      case 'expired':
      case 'denied':
        // Codes expire after 10 minutes; quietly show a fresh one.
        await this.beginPairing()
        return
    }
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.pollTimer = null
  }

  private sendDeck(cards: Card[]): void {
    this.deckVersion += 1
    this.send({ t: 'deck', cards, version: this.deckVersion })
  }

  private send(message: ServerMessage): void {
    if (this.closed) return
    this.ws.send(JSON.stringify(message))
  }
}
