import { type EvenHubEvent, OsEventTypeList } from '@evenrealities/even_hub_sdk'
import { type Gesture, GLASSES_TIMING } from '@soba/core'

/**
 * Turns raw Even Hub events into clean gestures. The firmware sends duplicate
 * events 50–100 ms apart and a tap can be followed by a stray scroll, so we
 * filter with the timings even-toolkit measured on hardware (gestures.ts).
 *
 * A tap arrives with eventType undefined (CLICK is 0 and protobuf drops zero
 * values), so the default is resolved inside each envelope, and taps are read
 * from both sysEvent and textEvent because hardware and simulator differ.
 */

export type LifecycleEvent = 'foreground-enter' | 'foreground-exit' | 'exit'

export interface InputHandlers {
  gesture: (gesture: Gesture) => void
  menu: (itemId: number) => void
  lifecycle: (event: LifecycleEvent) => void
}

function typeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

export class InputFilter {
  private lastTapAt = 0
  private lastDoubleAt = 0
  private lastScroll: { gesture: Gesture; at: number } | null = null
  private lastTextUpdateAt = 0

  constructor(private readonly handlers: InputHandlers) {}

  /** Call after any text write: a swipe right after a redraw is often noise. */
  notifyTextUpdate(): void {
    this.lastTextUpdateAt = Date.now()
  }

  handle(event: EvenHubEvent): void {
    const menuItem = event.menuItemClickEvent?.itemID
    if (menuItem) {
      this.handlers.menu(menuItem)
      return
    }

    const sys = typeOf(event.sysEvent)
    // Audio frames arrive with no sysEvent/textEvent; they never become gestures.
    const text = typeOf(event.textEvent ?? event.listEvent)
    const type = sys ?? text
    if (type === null) return

    switch (type) {
      case OsEventTypeList.FOREGROUND_ENTER_EVENT:
        this.handlers.lifecycle('foreground-enter')
        return
      case OsEventTypeList.FOREGROUND_EXIT_EVENT:
        this.handlers.lifecycle('foreground-exit')
        return
      case OsEventTypeList.SYSTEM_EXIT_EVENT:
      case OsEventTypeList.ABNORMAL_EXIT_EVENT:
        this.handlers.lifecycle('exit')
        return
      case OsEventTypeList.DOUBLE_CLICK_EVENT:
        this.emitDouble()
        return
      case OsEventTypeList.CLICK_EVENT:
        this.emitTap()
        return
      case OsEventTypeList.SCROLL_TOP_EVENT:
        this.emitScroll('up')
        return
      case OsEventTypeList.SCROLL_BOTTOM_EVENT:
        this.emitScroll('down')
        return
      case OsEventTypeList.LONG_PRESS_EVENT:
        this.handlers.gesture('long')
        return
      case OsEventTypeList.LONG_PRESS_RELEASE_EVENT:
        this.handlers.gesture('release')
        return
      default:
        return
    }
  }

  private emitTap(): void {
    const now = Date.now()
    if (now - this.lastTapAt < GLASSES_TIMING.tapCooldownMs) return
    if (now - this.lastDoubleAt < GLASSES_TIMING.tapCooldownMs) return
    this.lastTapAt = now
    this.handlers.gesture('tap')
  }

  private emitDouble(): void {
    const now = Date.now()
    if (now - this.lastDoubleAt < GLASSES_TIMING.tapCooldownMs) return
    this.lastDoubleAt = now
    this.handlers.gesture('double')
  }

  private emitScroll(gesture: 'up' | 'down'): void {
    const now = Date.now()
    if (now - this.lastTapAt < GLASSES_TIMING.scrollAfterTapSuppressMs) return
    if (now - this.lastTextUpdateAt < GLASSES_TIMING.scrollAfterTextUpdateMs) return
    if (
      this.lastScroll?.gesture === gesture &&
      now - this.lastScroll.at < GLASSES_TIMING.scrollSameDirectionMs
    ) {
      return
    }
    this.lastScroll = { gesture, at: now }
    this.handlers.gesture(gesture)
  }
}
