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
import { type DeckUser, receiptCard } from '../cards/deck'
import { setupCard } from '../cards/setup'
import { env } from '../env'
import { type GlassesSink, liveFor, type UserLive } from '../live/user-live'
import { displayName } from '../users'
import { hub } from './hub'
import { type PairingCode, pollPairing, sessionFromToken, startPairing } from './pairing'

type Session = NonNullable<Awaited<ReturnType<typeof sessionFromToken>>>

/** How long the "Unlinked" receipt stays before the fresh pairing code appears. */
const UNLINK_RECEIPT_MS = 2_500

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

  constructor(private readonly ws: WSContext) {}

  onMessage(raw: unknown): void {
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
    this.stopPolling()
    void this.setSession(null, null)
  }

  private async handle(message: ClientMessage): Promise<void> {
    switch (message.t) {
      case 'hello':
        await this.onHello(message.token)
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
        return
      case 'gesture':
        // Push-to-talk (long-press / release) is handled by the voice stage (S09).
        return
    }
  }

  private async onHello(token: string | undefined): Promise<void> {
    if (token) {
      const session = await sessionFromToken(token)
      if (session) {
        await this.setSession(session, token)
        return
      }
    }
    await this.beginPairing()
  }

  private onView(view: GlassView): void {
    if (this.session) hub.publishView(this.session.user.id, view)
  }

  private async onAct(cardId: string, actionId: string, requestId: string): Promise<void> {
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
        const { result, title } = await this.live.execute(actionId)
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
    if (!this.session) return null
    return {
      firstName: displayName(this.session.user),
      email: this.session.user.email.endsWith('.invalid') ? 'your Telegram' : this.session.user.email,
      linkedSince: new Date(this.session.session.createdAt),
    }
  }

  /** GlassesSink: the user's live state pushes a fresh deck here. */
  pushDeck(cards: Card[]): void {
    if (cards.length) this.sendDeck(cards)
  }

  private sendLinkedDeck(): void {
    if (this.live) this.pushDeck(this.live.deckFor(this))
  }

  private async setSession(session: Session | null, token: string | null): Promise<void> {
    const before = this.session?.user.id
    if (before && before !== session?.user.id) {
      this.live?.detach(this)
      this.live = null
      hub.glassesOffline(before)
    }
    this.session = session
    this.token = token
    if (session && before !== session.user.id) {
      hub.glassesOnline(session.user.id)
      this.live = liveFor(session.user.id)
      await this.live.attach(this)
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
