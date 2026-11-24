import {
  CreateStartUpPageContainer,
  type EvenAppBridge,
  RebuildPageContainer,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { GLASSES_TIMING, type GlassView } from '@soba/core'
import { menuObject, type SlotContent, slotContents, toContainer } from './layout'

/**
 * Owns the glasses page and keeps Bluetooth traffic minimal.
 * Measured on hardware: a page rebuild costs ~165 ms whatever its size, a text
 * upgrade ~83 ms per container. So one changed line is upgraded in place and
 * two or more trigger a single rebuild. Renders coalesce: if a new view arrives
 * while one is being drawn, only the latest is drawn next.
 */
export class Renderer {
  private started = false
  private drawn = new Map<number, SlotContent>()
  private pending: GlassView | null = null
  private drawing = false

  constructor(
    private readonly bridge: EvenAppBridge,
    private readonly onDrawn: (view: GlassView) => void,
  ) {}

  show(view: GlassView): void {
    this.pending = view
    if (!this.drawing) void this.loop()
  }

  /** Forget what is on the lens (e.g. after the menu or an exit dialog) so the next draw is a full rebuild. */
  invalidate(): void {
    this.drawn.clear()
  }

  private async loop(): Promise<void> {
    this.drawing = true
    try {
      while (this.pending) {
        const view = this.pending
        this.pending = null
        try {
          await this.draw(view)
          this.onDrawn(view)
        } catch (error) {
          console.error('[soba] render failed', error instanceof Error ? error.message : String(error))
          this.drawn.clear()
        }
      }
    } finally {
      this.drawing = false
    }
  }

  private async draw(view: GlassView): Promise<void> {
    const next = slotContents(view)
    const changed = next.filter((item) => {
      const prev = this.drawn.get(item.slot.id)
      return !prev || prev.content !== item.content || prev.brightness !== item.brightness
    })
    if (changed.length === 0 && this.started) return

    if (!this.started) {
      this.started = true
      const result = await withTimeout(
        this.bridge.createStartUpPageContainer(
          new CreateStartUpPageContainer({
            containerTotalNum: next.length,
            textObject: next.map(toContainer),
            menuObject: menuObject(),
          }),
        ),
      )
      if (result === 0) {
        this.remember(next)
        return
      }
      // The page already exists (WebView reload, Android resume): take it over.
      console.warn(`[soba] startup page exists (code ${result}); rebuilding`)
      await this.rebuild(next)
      return
    }

    if (changed.length === 1 && this.drawn.size === next.length) {
      const item = changed[0]!
      const ok = await withTimeout(
        this.bridge.textContainerUpgrade(
          new TextContainerUpgrade({
            containerID: item.slot.id,
            containerName: item.slot.name,
            content: item.content || ' ',
            textColor: item.brightness,
          }),
        ),
      )
      if (!ok) throw new Error('textContainerUpgrade returned false')
      this.drawn.set(item.slot.id, item)
      return
    }

    await this.rebuild(next)
  }

  private async rebuild(next: SlotContent[]): Promise<void> {
    const ok = await withTimeout(
      this.bridge.rebuildPageContainer(
        new RebuildPageContainer({
          containerTotalNum: next.length,
          textObject: next.map(toContainer),
          menuObject: menuObject(),
        }),
      ),
    )
    if (!ok) throw new Error('rebuildPageContainer returned false')
    this.remember(next)
  }

  private remember(items: SlotContent[]): void {
    this.drawn = new Map(items.map((item) => [item.slot.id, item]))
  }
}

/** One bad Bluetooth hop can hang a bridge call for ~30 s; never let it block the queue. */
function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('bridge call timed out')),
      GLASSES_TIMING.bridgeCallTimeoutMs,
    )
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}
