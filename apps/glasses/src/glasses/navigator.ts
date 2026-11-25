import { type Card, type Gesture, GLASSES_TIMING, type GlassView } from '@soba/core'
import {
  actionsView,
  cardView,
  confirmView,
  sendingView,
  type ViewContext,
  voiceView,
} from '@soba/glass-format'

/**
 * Navigation runs entirely on the plugin so it feels instant: swiping,
 * opening actions and the read-back never wait for the network. Only the final
 * tap on a read-back goes to the server, and the "Sending…" screen appears
 * before the server answers.
 *
 * Gestures: swipe = next/previous · tap = open/confirm · double-tap = back
 * (exit on the session card) · hold = talk. While talking the voice screen
 * owns the lens; an alert that fires meanwhile waits until it's done.
 */

type Mode =
  | { k: 'browse' }
  | { k: 'actions'; selected: number }
  | { k: 'confirm'; actionId: string; from: 'actions' | 'browse' | 'voice' }
  | { k: 'sending'; actionId: string; requestId: string }
  | { k: 'receipt'; card: Card; until: number }
  | { k: 'voice'; phase: 'listening' | 'thinking'; text: string; how: 'hold' | 'tap' }

export interface NavigatorEffects {
  act: (cardId: string, actionId: string, requestId: string) => void
  exit: () => void
  changed: () => void
}

export class Navigator {
  private deck: Card[] = []
  private index = 0
  private interrupt: Card | null = null
  /** An alert that arrived while talking or sending: shown once the lens is free. */
  private held: Card | null = null
  private mode: Mode = { k: 'browse' }
  private receiptTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly effects: NavigatorEffects) {}

  /** The card the user is looking at: an interrupt (alert, call) sits on top of the deck. */
  private get focus(): Card | undefined {
    return this.interrupt ?? this.deck[this.index]
  }

  /** True once any deck (live or cached) has been shown. */
  hasDeck(): boolean {
    return this.deck.length > 0
  }

  setDeck(cards: Card[]): void {
    const focusId = this.deck[this.index]?.id
    this.deck = cards
    const kept = focusId ? cards.findIndex((card) => card.id === focusId) : -1
    this.index = kept >= 0 ? kept : Math.min(this.index, Math.max(0, cards.length - 1))
    // An open action list or read-back whose action vanished falls back to browsing.
    if (this.mode.k === 'actions' && !this.focus?.actions.length) this.mode = { k: 'browse' }
    if (this.mode.k === 'confirm') {
      const actionId = this.mode.actionId
      if (!this.focus?.actions.some((a) => a.id === actionId)) this.mode = { k: 'browse' }
    }
    this.effects.changed()
  }

  /**
   * Something over the deck. `open` goes straight to that action's read-back (a
   * spoken trade); `voice` marks the card that ends a spoken command.
   */
  showInterrupt(card: Card, opts: { open?: string; voice?: boolean } = {}): void {
    if (opts.voice) {
      // The wearer cancelled that command already: its late answer is dropped.
      if (this.mode.k !== 'voice') return
    } else if (this.mode.k === 'voice' || this.mode.k === 'sending') {
      this.held = card
      return
    }
    this.interrupt = card
    const open = opts.open
    this.mode =
      open && card.actions.some((a) => a.id === open)
        ? { k: 'confirm', actionId: open, from: opts.voice ? 'voice' : 'browse' }
        : { k: 'browse' }
    this.effects.changed()
  }

  /** The mic opened: the lens shows "Listening…" before the server says a word. */
  voiceStart(how: 'hold' | 'tap'): void {
    this.mode = { k: 'voice', phase: 'listening', text: '', how }
    this.effects.changed()
  }

  /** The words so far, or "working it out" once the mic closed. */
  voiceHeard(phase: 'listening' | 'thinking', text?: string): void {
    if (this.mode.k !== 'voice') return
    // Once thinking, a late "listening" caption doesn't send it back.
    const next = this.mode.phase === 'thinking' ? 'thinking' : phase
    this.mode = { ...this.mode, phase: next, text: text ?? this.mode.text }
    this.effects.changed()
  }

  /** Cancelled, or the server ended it without a card: back to the deck. */
  voiceEnd(): void {
    if (this.mode.k !== 'voice') return
    this.mode = { k: 'browse' }
    this.releaseHeld()
    this.effects.changed()
  }

  get inVoice(): boolean {
    return this.mode.k === 'voice'
  }

  /** Can a spoken command start now? Not while an action is being sent. */
  get canTalk(): boolean {
    return this.mode.k !== 'sending' && this.mode.k !== 'voice'
  }

  private releaseHeld(): void {
    if (this.held && !this.interrupt) {
      this.interrupt = this.held
      this.held = null
    }
  }

  /** Server finished an action: show its receipt, then return to browsing. */
  actFinished(requestId: string, card: Card): void {
    if (this.mode.k !== 'sending' || this.mode.requestId !== requestId) return
    this.interrupt = null
    this.mode = { k: 'receipt', card, until: Date.now() + GLASSES_TIMING.receiptHoldMs }
    if (this.receiptTimer) clearTimeout(this.receiptTimer)
    this.receiptTimer = setTimeout(() => {
      if (this.mode.k === 'receipt') {
        this.mode = { k: 'browse' }
        this.releaseHeld()
        this.effects.changed()
      }
    }, GLASSES_TIMING.receiptHoldMs)
    this.effects.changed()
  }

  goToSession(): void {
    this.interrupt = null
    this.index = 0
    this.mode = { k: 'browse' }
    this.effects.changed()
  }

  /** Open the read-back for an action on the session deck by id (used by menu shortcuts). */
  openConfirm(cardId: string, actionId: string): void {
    const at = this.deck.findIndex((card) => card.id === cardId)
    if (at < 0) return
    this.interrupt = null
    this.index = at
    this.mode = { k: 'confirm', actionId, from: 'browse' }
    this.effects.changed()
  }

  gesture(gesture: Gesture): void {
    const focus = this.focus
    if (!focus) return

    switch (this.mode.k) {
      case 'browse':
        this.browse(gesture, focus)
        return
      case 'actions':
        this.actions(gesture, focus, this.mode.selected)
        return
      case 'confirm':
        this.confirm(gesture, focus, this.mode)
        return
      case 'sending':
      case 'voice':
        return
      case 'receipt':
        if (gesture === 'tap' || gesture === 'double') {
          this.mode = { k: 'browse' }
          this.releaseHeld()
          this.effects.changed()
        }
        return
    }
  }

  private browse(gesture: Gesture, focus: Card): void {
    if (gesture === 'down' || gesture === 'up') {
      if (this.interrupt || this.deck.length < 2) return
      const step = gesture === 'down' ? 1 : -1
      this.index = (this.index + step + this.deck.length) % this.deck.length
      this.effects.changed()
      return
    }
    if (gesture === 'tap') {
      if (focus.actions.length === 1) {
        this.mode = { k: 'confirm', actionId: focus.actions[0]!.id, from: 'browse' }
      } else if (focus.actions.length > 1) {
        this.mode = { k: 'actions', selected: 0 }
      } else {
        return
      }
      this.effects.changed()
      return
    }
    if (gesture === 'double') {
      if (this.interrupt) {
        this.interrupt = null
        this.releaseHeld()
      } else if (this.index !== 0) {
        this.index = 0
      } else {
        this.effects.exit()
        return
      }
      this.effects.changed()
    }
  }

  private actions(gesture: Gesture, focus: Card, selected: number): void {
    const count = focus.actions.length
    if (gesture === 'down' || gesture === 'up') {
      const step = gesture === 'down' ? 1 : -1
      this.mode = { k: 'actions', selected: (selected + step + count) % count }
    } else if (gesture === 'tap') {
      this.mode = { k: 'confirm', actionId: focus.actions[selected]!.id, from: 'actions' }
    } else if (gesture === 'double') {
      this.mode = { k: 'browse' }
    } else {
      return
    }
    this.effects.changed()
  }

  private confirm(gesture: Gesture, focus: Card, mode: Extract<Mode, { k: 'confirm' }>): void {
    if (gesture === 'tap') {
      const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      this.mode = { k: 'sending', actionId: mode.actionId, requestId }
      this.effects.changed()
      this.effects.act(focus.id, mode.actionId, requestId)
      return
    }
    if (gesture === 'double') {
      if (mode.from === 'voice') {
        // A spoken trade that isn't wanted goes away entirely.
        this.interrupt = null
        this.mode = { k: 'browse' }
        this.releaseHeld()
        this.effects.changed()
        return
      }
      const selected = Math.max(
        0,
        focus.actions.findIndex((a) => a.id === mode.actionId),
      )
      this.mode = mode.from === 'actions' ? { k: 'actions', selected } : { k: 'browse' }
      this.effects.changed()
    }
  }

  /** The screen for the current state. */
  view(ctx: ViewContext): GlassView | null {
    if (this.mode.k === 'voice') {
      return voiceView({ phase: this.mode.phase, text: this.mode.text, how: this.mode.how }, ctx)
    }
    const focus = this.focus
    if (!focus) return null
    switch (this.mode.k) {
      case 'browse': {
        const position =
          !this.interrupt && this.deck.length > 1 ? `${this.index + 1}/${this.deck.length}` : undefined
        return cardView(focus, ctx, position)
      }
      case 'actions':
        return actionsView(focus, this.mode.selected, ctx)
      case 'confirm': {
        const action = focus.actions.find((a) => a.id === (this.mode as { actionId: string }).actionId)
        return action ? confirmView(focus, action, ctx) : cardView(focus, ctx)
      }
      case 'sending': {
        const action = focus.actions.find((a) => a.id === (this.mode as { actionId: string }).actionId)
        return action ? sendingView(focus, action, ctx) : cardView(focus, ctx)
      }
      case 'receipt':
        return cardView(this.mode.card, ctx)
    }
    return cardView(focus, ctx)
  }

  /** True while the action pipeline owns the screen (no stray swipes). */
  get busy(): boolean {
    return this.mode.k === 'sending'
  }
}
