import {
  availability,
  type Card,
  type ClientMessage,
  ClientMessageSchema,
  fitCard,
  type GlassView,
  MENU,
  networkOf,
  PAIRING,
  SETUP_TRY_ACTION,
  type ServerMessage,
  type ShortcutSummary,
  TRY_EXIT_ACTION,
  VENUES,
} from '@soba/core'
import type { WSContext } from 'hono/ws'
import { auth } from '../auth'
import { clockTime } from '../cards/alerts'
import { type DeckUser, receiptCard, resultCard, resultStatus } from '../cards/deck'
import { setupCard } from '../cards/setup'
import { fillDemoIfEmpty, startDemo } from '../demo/start'
import { env } from '../env'
import { lensActivity } from '../glasses/activity'
import { touchGlasses } from '../glasses/repo'
import {
  type Executed,
  type GlassesPrefs,
  type GlassesSink,
  liveFor,
  SHORTCUT_SKIP_PREFIX,
  type UserLive,
} from '../live/user-live'
import { guestsFull, isGuest } from '../sandbox/limits'
import { getViewMode, setViewMode } from '../settings'
import { shortcutEvents } from '../shortcuts/events'
import { updateShortcut } from '../shortcuts/repo'
import { createGuest, endTry, inTry, startTry } from '../try/lease'
import { displayName } from '../users'
import { VoiceSession } from '../voice/session'
import { hub } from './hub'
import { consumeJoinCode } from './join'
import { type PairingCode, pollPairing, sessionFromToken, startPairing } from './pairing'

/** Website-glasses messages that act for the account (and so need its session still alive). */
const WEB_ACTS = new Set(['act', 'voice', 'say', 'menu', 'mute', 'skip'])
const WEB_SESSION_RECHECK_MS = 15_000

/**
 * Taps by user and request id, with their answer once there is one: the same
 * request arriving twice (a resend after a reconnect) is answered, never run
 * again (final spec, "Repeated transport messages must not create duplicate trades").
 */
const taps = new Map<string, { at: number; reply: ServerMessage | null }>()
const TAP_MEMORY_MS = 15 * 60_000

function rememberTap(key: string): void {
  const now = Date.now()
  for (const [k, v] of taps) if (now - v.at > TAP_MEMORY_MS) taps.delete(k)
  taps.set(key, { at: now, reply: null })
}

/** A burst of Activity (a bulk run, several fills) becomes one update of the lens's list. */
const NOTIFY_DEBOUNCE_MS = 600

type Session = NonNullable<Awaited<ReturnType<typeof sessionFromToken>>>

/** How long the "Unlinked" receipt stays before the fresh pairing code appears. */
const UNLINK_RECEIPT_MS = 2_500
/** A Try is kept (its seat stays the visitor's) at most this often while the glasses are used. */
const TRY_TOUCH_MS = 5 * 60_000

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
  private pairingGeneration = 0
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false
  /** On the wearer's face (the plugin reports the Even app's wearing sensor). */
  private worn = true
  /** Stops listening for the user's new Activity (Notifications). */
  private stopActivity: (() => void) | null = null
  private notifyTimer: ReturnType<typeof setTimeout> | null = null
  private deckVersion = 0
  /** When this Try was last kept (a seat stays a visitor's while they use it). */
  private triedAt = 0
  /** The phone's time zone, from hello: clock times on the lens are the wearer's. */
  private timeZone: string | undefined
  /** Hold to talk: one spoken command at a time, on whichever account the lens shows. */
  private readonly voice = new VoiceSession({
    send: (message) => this.send(message),
    target: () => {
      if (this.session && this.live)
        return { engine: this.live, sink: this, demo: false, guest: isGuest(this.session.user) }
      return null
    },
  })

  /**
   * @param web The sandbox's virtual glasses: the guest session read from the
   * socket's own cookie (app.ts checks the origin). Null for real glasses.
   */
  constructor(
    private readonly ws: WSContext,
    private readonly web: Session | null = null,
  ) {}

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
    if (this.notifyTimer) clearTimeout(this.notifyTimer)
    this.voice.close()
    this.stopPolling()
    void this.setSession(null, null)
  }

  /** When the website socket's session was last found alive. */
  private webCheckedAt = 0

  /**
   * Real glasses carry their own token; the website's carry the browser's
   * session, read once at the upgrade. Before anything that acts, check it
   * still exists (at most every 15 s); if it was revoked, say so and close.
   */
  private async webSessionAlive(): Promise<boolean> {
    if (!this.web) return true
    const now = Date.now()
    if (now - this.webCheckedAt < WEB_SESSION_RECHECK_MS) return true
    const alive = await sessionFromToken(this.web.session.token).catch(() => null)
    if (alive && alive.user.id === this.web.user.id) {
      this.webCheckedAt = now
      return true
    }
    this.send({ t: 'error', code: 'not_signed_in', message: 'Signed out. Reload the page to sign in again.' })
    this.ws.close()
    return false
  }

  /** Glasses trying Sōba: a visitor (no token from a link) on its lent practice accounts. Not the sandbox tab. */
  private trying(): boolean {
    return Boolean(this.session && !this.web && isGuest(this.session.user))
  }

  /**
   * Try on the lens: a visitor made for these
   * glasses, Sōba's practice accounts lent to it, and a session token the
   * plugin keeps like a link's, so a restart comes back to the same Try.
   */
  private async enterTry(requestId: string): Promise<void> {
    if (await guestsFull()) {
      this.finish(requestId, false, 'Try', ['Try is busy right now', 'Link your own glasses instead'])
      return
    }
    this.stopPolling()
    const guestId = await createGuest()
    const lent = await startDemo(guestId, { guest: true })
    const ctx = await auth.$context
    const created = await ctx.internalAdapter.createSession(guestId)
    const session = await sessionFromToken(created.token)
    if (!session) {
      this.finish(requestId, false, 'Try', ['Couldn’t start Try', 'Try again in a moment'])
      await this.beginPairing()
      return
    }
    this.triedAt = Date.now()
    this.send({ t: 'session', token: created.token, name: 'Sōba demo' })
    await this.setSession(session, created.token)
    this.send({ t: 'try', on: true })
    const busy = lent.busy.map((v) => VENUES[v].name)
    this.finish(requestId, true, 'Try', [
      'A demo account, set up for you',
      busy.length ? `${busy.join(', ')} busy, back soon` : 'Every feature works',
    ])
  }

  /** A Try session reconnected: its seat again (a new one if it was given back meanwhile). */
  private async resumeTry(): Promise<void> {
    if (!this.session) return
    if (!(await inTry(this.session.user.id))) await startDemo(this.session.user.id, { guest: true })
    this.triedAt = Date.now()
    this.send({ t: 'try', on: true })
  }

  /**
   * Still trying: the logins stay theirs (kept at most every few minutes), and
   * a seat that came back since they started is lent to them now.
   */
  private keepTry(): void {
    if (!this.trying() || Date.now() - this.triedAt < TRY_TOUCH_MS) return
    this.triedAt = Date.now()
    void startTry(this.session!.user.id).catch(() => null)
  }

  /** Menu → Link my glasses: the seat goes back, the session ends, and a code to link your own. */
  private async leaveTry(requestId: string): Promise<void> {
    const session = this.session
    if (!session || !this.trying()) return
    await endTry(session.user.id)
    const token = this.token
    await this.setSession(null, null)
    if (token) await (await auth.$context).internalAdapter.deleteSession(token).catch(() => {})
    this.send({ t: 'try', on: false })
    this.send({ t: 'unlinked' })
    this.finish(requestId, true, 'Try', ['Demo accounts given back', 'Getting your code...'])
    await this.beginPairing()
  }

  /** Menu → Switch Live / Practice: the glasses and the website follow together. */
  private async switchMode(): Promise<void> {
    if (!this.session || !this.live) return
    const userId = this.session.user.id
    const next = (await getViewMode(userId)) === 'live' ? 'test' : 'live'
    // A visitor trying Sōba has practice money only: Real needs their own account.
    if (next === 'live' && isGuest(this.session.user)) {
      this.send({
        t: 'interrupt',
        card: {
          id: `try-real:${Date.now()}`,
          kind: 'notice',
          title: 'Demo',
          mode: 'test',
          body: [
            { text: 'Real money needs your own account', tone: 'bright' },
            { text: 'Link my glasses, from the menu', tone: 'normal' },
          ],
          actions: [],
        },
      })
      return
    }
    await setViewMode(userId, next)
    if (next === 'test' && !isGuest(this.session!.user)) await fillDemoIfEmpty(userId)
    await this.live.modeChanged()
    this.scheduleActivity(0)
  }

  /** The lens's Activity, newest first; re-sent (debounced) whenever Activity changes. */
  private scheduleActivity(delayMs = NOTIFY_DEBOUNCE_MS): void {
    if (this.notifyTimer) clearTimeout(this.notifyTimer)
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null
      void this.sendActivity()
    }, delayMs)
  }

  /** A page of Activity: the newest, or (`cursor`) the page after the one the lens has. */
  private async sendActivity(cursor?: string): Promise<void> {
    const session = this.session
    if (!session || this.closed || !this.live) return
    try {
      const mode = await getViewMode(session.user.id)
      const page = await lensActivity(session.user.id, mode, this.live.activityLookups(), cursor)
      if (this.session === session && !this.closed)
        this.send({
          t: 'activity',
          items: page.items,
          more: page.more,
          ...(page.cursor ? { cursor: page.cursor } : {}),
          ...(cursor ? { older: true } : {}),
        })
    } catch (error) {
      console.warn(`[gateway] activity: ${String(error).slice(0, 120)}`)
    }
  }

  /** The phone page's pause switch: a short Result on the lens says until when. */
  private async muteFromGlasses(on: boolean): Promise<void> {
    if (!this.session || !this.live) return
    const until = await this.live.mute(on)
    this.pushInterrupt(
      resultCard({
        target: 'alerts',
        mode: this.live.portfolio().mode,
        status: 'Done',
        lines:
          until === null
            ? ['Alerts and requests resumed', 'New notices show on the lens']
            : [`Paused till ${clockTime(until, this.timeZone)}`, 'Notices and requests wait in Activity'],
      }),
    )
  }

  private async handle(message: ClientMessage): Promise<void> {
    // The website's glasses act as the browser's session: signed out (here or from another
    // device's Settings), they stop acting at once rather than at the next page load.
    if (WEB_ACTS.has(message.t) && !(await this.webSessionAlive())) return
    switch (message.t) {
      case 'hello':
        this.timeZone = message.timeZone
        this.worn = message.worn !== false
        if (message.web) await this.onWebHello()
        else if (message.join && (await this.onJoin(message.join))) return
        else await this.onHello(message.token)
        return
      case 'ping':
        this.send({ t: 'pong', at: message.at })
        return
      case 'view':
        this.keepTry()
        this.onView(message.view)
        return
      case 'act': {
        // A repeated tap message (a resend after a reconnect) never runs twice: its first answer is sent again.
        this.keepTry()
        const key = `${this.session?.user.id ?? 'anon'}:${message.requestId}`
        const seen = taps.get(key)
        if (seen) {
          if (seen.reply) this.send(seen.reply)
          return
        }
        rememberTap(key)
        this.tapKeys.set(message.requestId, key)
        await this.onAct(message.cardId, message.actionId, message.requestId, message.terms)
        return
      }
      case 'menu':
        // The lens's own menu items run on the plugin; the network switch is the server's.
        if (message.itemId === MENU.switchMode) await this.switchMode()
        return
      case 'activityOlder':
        await this.sendActivity(message.cursor)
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
      case 'worn':
        this.worn = message.on
        this.live?.setWorn(this, message.on)
        // Back on: a fresh Activity page, so the lens can say what happened "While away".
        if (message.on) this.scheduleActivity(0)
        return
      case 'voiceCancel':
        this.voice.cancel()
        return
      case 'say':
        // Typed commands only on the sandbox's virtual glasses; real ones have a microphone.
        if (this.web && this.session) await this.voice.typed(message.text)
        return
      case 'mic':
        await this.live?.setMic(message.source)
        return
      case 'skip':
        // Skip on a shortcut's proposal: nothing runs; Activity says Skipped.
        if (message.actionId.startsWith(SHORTCUT_SKIP_PREFIX))
          await this.live?.skipShortcut(message.actionId.slice(SHORTCUT_SKIP_PREFIX.length), 'lens')
        return
      case 'shortcut':
        // Phone page: switch one on or off.
        if (this.session && this.live) {
          await updateShortcut(this.session.user.id, message.id, { on: message.on }).catch(() => null)
          await this.live.shortcutsChanged()
          hub.publishShortcuts(this.session.user.id)
          shortcutEvents.emit('changed', this.session.user.id)
        }
        return
    }
  }

  /**
   * The simulator opened with a website join code: these glasses sign in as
   * that account (a demo account or a member's) without typing a code. A used,
   * unknown or expired code falls through to the usual hello.
   */
  private async onJoin(code: string): Promise<boolean> {
    const userId = consumeJoinCode(code)
    if (!userId) return false
    this.stopPolling()
    const ctx = await auth.$context
    const created = await ctx.internalAdapter.createSession(userId)
    const session = await sessionFromToken(created.token)
    if (!session) return false
    const visitor = isGuest(session.user)
    this.send({ t: 'session', token: created.token, name: visitor ? 'Sōba demo' : displayName(session.user) })
    await this.setSession(session, created.token)
    if (visitor) await this.resumeTry()
    return true
  }

  private async onHello(token: string | undefined): Promise<void> {
    if (token) {
      const session = await sessionFromToken(token)
      if (session) {
        const visitor = isGuest(session.user)
        // Every reconnect says who these glasses belong to (the phone page shows it), not only a fresh link.
        this.send({ t: 'session', token, name: visitor ? 'Sōba demo' : displayName(session.user) })
        await this.setSession(session, token)
        if (visitor) await this.resumeTry()
        return
      }
    }
    // A Try that ended (the visitor's hour is up) or a link that's gone: Link or Try again.
    this.send({ t: 'try', on: false })
    await this.beginPairing()
  }

  /**
   * The sandbox's virtual glasses: the guest this browser is signed in as. No
   * token is ever sent to the page (its cookie stays httpOnly), and no linked
   * glasses are recorded: Settings never lists a browser tab as a pair.
   */
  private async onWebHello(): Promise<void> {
    if (!this.web) {
      this.send({ t: 'error', code: 'not_signed_in', message: 'Open Sōba on the website first.' })
      return
    }
    await this.setSession(this.web, null)
  }

  private onView(view: GlassView): void {
    // The demo is shared by everyone; one visitor's lens isn't anyone else's business.
    if (this.session) hub.publishView(this.session.user.id, view)
  }

  private async onAct(cardId: string, actionId: string, requestId: string, terms?: string): Promise<void> {
    if (actionId === SETUP_TRY_ACTION && !this.session) {
      await this.enterTry(requestId)
      return
    }
    if (actionId === TRY_EXIT_ACTION) {
      await this.leaveTry(requestId)
      return
    }
    if (!this.session) {
      this.finish(requestId, false, 'glasses', ['Not sent', 'Link these glasses first'])
      return
    }
    switch (actionId) {
      case 'device.unlink':
        // The sandbox's glasses are the guest itself: nothing to unlink, the hour ends on its own.
        if (this.web)
          this.finish(requestId, false, 'glasses', [
            'These are the website’s glasses',
            'Unlink a G2 in Settings',
          ])
        else await this.unlink(requestId)
        return
      default: {
        if (!this.live) {
          this.finish(requestId, false, 'action', ['Not sent', 'That action is no longer available'])
          return
        }
        const executed = await this.live.execute(actionId, this.timeZone, terms)
        if (executed.changed) {
          // Nothing went out: the terms on the lens no longer hold. A new review, read again.
          this.send({
            t: 'actStatus',
            requestId,
            status: 'changed',
            card: executed.changed.card,
            actionId: executed.changed.actionId,
          })
          return
        }
        if (!executed.result.ok)
          console.warn(`[gateway] action ${actionId} on ${cardId} failed: ${executed.result.headline}`)
        this.finishResult(requestId, executed)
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
    this.finish(requestId, true, 'glasses', ['Unlinked', 'Your accounts are untouched'])
    this.send({ t: 'unlinked' })
    setTimeout(() => {
      if (!this.closed) void this.beginPairing()
    }, UNLINK_RECEIPT_MS)
  }

  /** A Result that isn't a venue action's (the demo, unlinking): no Activity record. */
  private finish(requestId: string, ok: boolean, target: string, lines: string[]): void {
    this.send({
      t: 'actStatus',
      requestId,
      status: ok ? 'done' : 'failed',
      card: resultCard({
        target,
        mode: this.live?.portfolio().mode,
        status: ok ? 'Done' : 'Not sent',
        lines,
      }),
    })
  }

  /** An action's Result (final spec, "Result, per outcome"): its status word, what happened, where it's saved. */
  private finishResult(requestId: string, executed: Executed): void {
    const { result } = executed
    const lines = result.lines?.length
      ? [result.headline, ...result.lines]
      : [
          result.headline,
          result.detail ?? '',
          result.outcome === 'rejected' ? 'No fill reported' : '',
        ].filter(Boolean)
    this.send({
      t: 'actStatus',
      requestId,
      status: result.ok ? 'done' : 'failed',
      card: resultCard({
        target: executed.target ?? executed.title,
        mode: executed.mode ?? this.live?.portfolio().mode,
        status: resultStatus(result),
        lines,
        record: executed.record,
        unsaved: executed.unsaved,
      }),
    })
  }

  deckUser(): DeckUser | null {
    if (!this.session) return null
    return {
      firstName: displayName(this.session.user),
      email: this.session.user.email.endsWith('.invalid') ? 'your Telegram' : this.session.user.email,
      linkedSince: new Date(this.session.session.createdAt),
      timeZone: this.timeZone,
    }
  }

  /** GlassesSink: the account is gone (a sandbox guest's hour is up): end this socket. */
  close(): void {
    if (this.closed) return
    this.ws.close(4001, 'Account removed')
  }

  /** GlassesSink: the user's live state pushes a fresh deck here. */
  pushInterrupt(card: Card): void {
    this.send({ t: 'interrupt', card })
  }

  /** GlassesSink: alert settings and mute, for the phone page. */
  pushPrefs(prefs: GlassesPrefs): void {
    this.send({ t: 'prefs', ...prefs })
  }

  withdraw(cardId: string, reason: 'expired' | 'handled'): void {
    this.send({ t: 'withdraw', cardId, reason })
  }

  pushShortcuts(items: ShortcutSummary[]): void {
    this.send({ t: 'shortcuts', items })
  }

  pushDeck(cards: Card[]): void {
    if (cards.length)
      // Trying Sōba: every frame says Try (the header), never the visitor's own.
      this.sendDeck(this.trying() ? cards.map((card) => ({ ...card, trying: true as const })) : cards)
    this.sendApps()
  }

  private lastApps = ''

  /** The phone page lists the connected apps and their health; sent only when it changes. */
  private sendApps(): void {
    const live = this.live
    if (!live) return
    const portfolio = live.portfolio()
    const message = {
      t: 'apps' as const,
      mode: portfolio.mode,
      apps: portfolio.connections.map((c) => ({
        venue: c.venue,
        connectionId: c.connectionId,
        login: c.login.state,
        warnings: c.login.warnings,
        ...(c.money ? { money: { copy: c.money.copy, fixCopy: c.money.fixCopy } } : {}),
        condition:
          availability(
            c.venue,
            networkOf(c.mode),
            c.venue === 'polymarket'
              ? 'bet'
              : c.venue === 'coinbase'
                ? 'swap'
                : ['trust', 'gram'].includes(c.venue)
                  ? 'send'
                  : 'open',
            c.login,
            'web',
          ).condition ?? undefined,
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
    // A browser tab is not a pair of glasses: nothing to list or unlink in Settings.
    if (session && !this.web) {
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
      this.stopActivity?.()
      this.stopActivity = null
    }
    this.session = session
    this.token = token
    if (session && before !== session.user.id) {
      hub.glassesOnline(session.user.id)
      const live = liveFor(session.user.id)
      this.live = live
      await live.attach(this)
      // Connected while off the face (the phone keeps the plugin running): it counts from now on.
      if (!this.worn) live.setWorn(this, false)
      // The glasses may have gone (or switched account) while attaching.
      if (this.closed || this.live !== live) return
      this.pushPrefs(live.currentPrefs())
      this.stopActivity = hub.onActivity(session.user.id, () => this.scheduleActivity())
      this.scheduleActivity(0)
    }
  }

  private async beginPairing(): Promise<void> {
    this.stopPolling()
    this.sendDeck([setupCard({ displayHost: env.WEB_DISPLAY_HOST })])
    const generation = this.pairingGeneration
    let code: PairingCode
    try {
      code = await startPairing()
    } catch {
      if (generation !== this.pairingGeneration || this.closed || this.session) return
      this.send({
        t: 'error',
        code: 'pairing_unavailable',
        message: 'Couldn’t get your link code. Trying again…',
      })
      this.pollTimer = setTimeout(() => void this.beginPairing(), PAIRING.pollIntervalMs)
      return
    }
    if (generation !== this.pairingGeneration || this.closed || this.session) return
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
    if (this.closed || this.pairing !== code) return
    switch (result.status) {
      case 'pending':
        this.schedulePoll(intervalMs)
        return
      case 'slow_down':
        this.schedulePoll(intervalMs + 5_000)
        return
      case 'approved': {
        const session = await sessionFromToken(result.token).catch(() => null)
        if (this.closed || this.pairing !== code) return
        this.pairing = null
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
    this.pairingGeneration += 1
    this.pairing = null
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.pollTimer = null
  }

  private sendDeck(cards: Card[]): void {
    this.deckVersion += 1
    this.send({ t: 'deck', cards, version: this.deckVersion })
  }

  /** Taps in flight here, by request id: their answer is remembered for a repeat. */
  private readonly tapKeys = new Map<string, string>()

  private send(message: ServerMessage): void {
    message = fitted(message)
    if (message.t === 'actStatus') {
      const key = this.tapKeys.get(message.requestId)
      const tap = key ? taps.get(key) : undefined
      if (tap) tap.reply = message
      this.tapKeys.delete(message.requestId)
    }
    if (this.closed) return
    this.ws.send(JSON.stringify(message))
  }
}

/**
 * Every card trimmed to the lens's limits before it leaves: the plugin drops a
 * whole message when one card breaks a limit, which would freeze the lens on
 * an old Home. A trim is logged so the card's builder can be fixed.
 */
function fitted(message: ServerMessage): ServerMessage {
  const fit = (card: Card): Card => {
    const out = fitCard(card)
    if (out !== card) console.warn(`[glasses] card ${card.id} trimmed to fit the lens`)
    return out
  }
  if (message.t === 'deck') return { ...message, cards: message.cards.map(fit) }
  if (message.t === 'interrupt' || message.t === 'actStatus') return { ...message, card: fit(message.card) }
  return message
}
