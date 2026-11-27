import {
  CreateStartUpPageContainer,
  type EvenAppBridge,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  RebuildPageContainer,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { GLASSES_TIMING, type GlassView, LENS } from '@soba/core'
import { imagesKey, lensImages, tilePng } from '@soba/glass-format/pictures'
import {
  CAPTURE_SLOT_ID,
  imageContainers,
  imageSlotsFor,
  type LensMenu,
  menuObject,
  SLOTS,
  type Slot,
  type SlotContent,
  slotContents,
  toContainer,
} from './layout'

/** Lines that name the screen (its title and its hint): when they're unchanged, it's the same screen. */
const SCREEN_SLOTS = new Set<number>([SLOTS.headerLeft.id, SLOTS.hint.id])

/**
 * Owns the glasses page and keeps Bluetooth traffic low.
 * Measured on hardware: a page rebuild costs ~165 ms whatever its size, a text
 * upgrade ~83 ms per container. A rebuild also drops the input container while
 * it runs (a gesture then is lost), so new values on the same screen are always
 * upgraded in place, line by line, and only a new screen with more than
 * GLASSES_TIMING.maxInPlaceUpgrades changed lines rebuilds. Renders coalesce: if
 * a new view arrives while one is being drawn, the drawing stops at the next
 * line and only the latest is drawn next.
 *
 * Images (Detail's chart, an alert's icon) go after the text, only when they
 * changed; if the glasses refuse one, the view is drawn as full text instead
 * for LENS.pictureRetryMs.
 */
export class Renderer {
  private started = false
  private drawn = new Map<number, SlotContent>()
  /** The image containers on the page now, as a key ('' for none). Changing them is a new page. */
  private layout = ''
  /** The menu as last sent (who's wearing, and what Pause and the network switch say). */
  private menu: string | null = null
  /** The images those containers show now ('' after a rebuild clears them). */
  private sentImages = ''
  /** When the glasses last refused an image. */
  private imagesFailedAt = 0
  private pending: GlassView | null = null
  private drawing = false
  /** The OS menu or exit dialog is over our page: no writes until it's gone. */
  private paused = false

  constructor(
    private readonly bridge: EvenAppBridge,
    private readonly getMenu: () => LensMenu,
    /** A view was drawn whole: `shown` as it is on the lens (text instead of refused images), `asked` as given. */
    private readonly onDrawn: (shown: GlassView, asked: GlassView) => void,
    /**
     * The page was laid out again (created, rebuilt, or the input line rewritten): the firmware
     * may fire a stray scroll right after, so the input filter ignores scrolls for a moment.
     * Value changes on other lines don't call it, so price ticks never swallow a swipe.
     */
    private readonly onRelayout: () => void = () => {},
  ) {}

  show(view: GlassView): void {
    this.pending = view
    if (!this.drawing && !this.paused) void this.loop()
  }

  /** The OS takes the lens: a draw under way stops at its next line, and nothing more goes out. */
  pause(): void {
    this.paused = true
  }

  /** The lens is ours again: whatever is pending is drawn. */
  resume(): void {
    this.paused = false
    if (this.pending && !this.drawing) void this.loop()
  }

  /** Forget what is on the lens (e.g. after the menu or an exit dialog) so the next draw is a full rebuild. */
  invalidate(): void {
    this.drawn.clear()
    this.sentImages = ''
  }

  private async loop(): Promise<void> {
    this.drawing = true
    try {
      while (this.pending && !this.paused) {
        const asked = this.pending
        const view = this.shown(asked)
        this.pending = null
        try {
          // Only a draw that reached its last line counts: one cut short isn't on the lens.
          if (await this.draw(view)) this.onDrawn(view, asked)
          else this.pending ??= asked
        } catch (error) {
          console.error('[soba] render failed', error instanceof Error ? error.message : String(error))
          // Treat the page as lost: the next draw creates it again (or rebuilds it if it's still
          // there), instead of retrying a rebuild on a page that may no longer exist.
          this.drawn.clear()
          this.started = false
          this.sentImages = ''
        }
      }
    } finally {
      this.drawing = false
    }
  }

  /** The view as it will be drawn: without images (full text instead) while the glasses refuse them. */
  private shown(view: GlassView): GlassView {
    if (!imagesKey(view) || Date.now() - this.imagesFailedAt > LENS.pictureRetryMs) return view
    const { picture: _picture, icon: _icon, textOnly, ...rest } = view
    return { ...rest, body: textOnly ?? view.body }
  }

  /** Draws the view; false when it stopped part way for a newer view or the OS overlay. */
  private async draw(view: GlassView): Promise<boolean> {
    const slots = imageSlotsFor(view)
    // Not finished: the lines left go out with the next draw (tracked line by line).
    if (!(await this.drawText(view, slots))) return false
    // Images go last: the text is complete first, and a failed image leaves it whole. A newer view
    // waiting with other images (a swipe to another screen) goes first and sends its own; one with
    // the same images (a price tick, every second) doesn't hold them back, or they'd never be sent.
    const next = this.pending ? this.shown(this.pending) : null
    if (slots.length && (!next || imagesKey(next) === imagesKey(view))) await this.drawImages(view, slots)
    return true
  }

  private async drawText(view: GlassView, slots: Slot[]): Promise<boolean> {
    const next = slotContents(view)
    const layout = layoutKey(slots)
    const access = this.getMenu()
    const menuKey = JSON.stringify(access)
    const changed = next.filter((item) => {
      const prev = this.drawn.get(item.slot.id)
      return !prev || prev.content !== item.content || prev.brightness !== item.brightness
    })
    // Adding, removing or moving image containers is a new page.
    // A new menu (Pause became Resume, Practice became Real) is a new page too: the OS keeps the old one.
    const layoutChanged = this.started && (layout !== this.layout || menuKey !== this.menu)
    if (changed.length === 0 && this.started && !layoutChanged) return true
    if (this.paused) return false

    if (!this.started) {
      this.started = true
      const images = imageContainers(slots)
      const result = await withTimeout(
        this.bridge.createStartUpPageContainer(
          new CreateStartUpPageContainer({
            containerTotalNum: next.length + images.length,
            textObject: next.map(toContainer),
            ...(images.length ? { imageObject: images } : {}),
            menuObject: menuObject(access),
          }),
        ),
      )
      if (result === 0) {
        this.remember(next, layout, access)
        this.onRelayout()
        return true
      }
      // The page already exists (WebView reload, Android resume): take it over.
      console.warn(`[soba] startup page exists (code ${result}); rebuilding`)
      await this.rebuild(next, slots, access)
      return true
    }

    // The same screen with new values (a price tick on Home changes up to five lines): never
    // rebuild for it, so the input container is always there for a swipe. A rebuild is for a new
    // screen (another hint or title), where it's faster than many upgrades and follows a gesture.
    const sameScreen =
      !layoutChanged &&
      this.drawn.size === next.length &&
      next.every(
        (item) => !SCREEN_SLOTS.has(item.slot.id) || this.drawn.get(item.slot.id)?.content === item.content,
      )
    if (
      sameScreen ||
      (!layoutChanged &&
        changed.length <= GLASSES_TIMING.maxInPlaceUpgrades &&
        this.drawn.size === next.length)
    ) {
      // One at a time: the bridge must never see two writes at once.
      for (const item of changed) {
        // A newer view (the wearer's swipe) is waiting: stop here and draw that instead. What's on
        // the lens is tracked line by line, so the next draw upgrades whatever is still out of date.
        if (this.pending || this.paused) return false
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
        if (item.slot.id === CAPTURE_SLOT_ID) this.onRelayout()
      }
      return true
    }

    await this.rebuild(next, slots, access)
    return true
  }

  private async rebuild(next: SlotContent[], slots: Slot[], access: LensMenu): Promise<void> {
    const images = imageContainers(slots)
    const ok = await withTimeout(
      this.bridge.rebuildPageContainer(
        new RebuildPageContainer({
          containerTotalNum: next.length + images.length,
          textObject: next.map(toContainer),
          ...(images.length ? { imageObject: images } : {}),
          menuObject: menuObject(access),
        }),
      ),
    )
    if (!ok) throw new Error('rebuildPageContainer returned false')
    this.remember(next, layoutKey(slots), access)
    this.onRelayout()
  }

  private remember(items: SlotContent[], layout: string, access: LensMenu): void {
    this.drawn = new Map(items.map((item) => [item.slot.id, item]))
    this.layout = layout
    this.menu = JSON.stringify(access)
    // A new page starts with empty image containers.
    this.sentImages = ''
  }

  /**
   * The view's image tiles, one at a time (the bridge must never see two writes
   * at once). Only when they changed or the page was rebuilt: a chart's numbers
   * change at most once a minute, an alert's icon once per alert.
   */
  private async drawImages(view: GlassView, slots: Slot[]): Promise<void> {
    const key = imagesKey(view)
    if (key === this.sentImages || this.layout !== layoutKey(slots)) return
    const started = performance.now()
    const tiles = lensImages(view)
    let bytes = 0
    for (const [i, tile] of tiles.entries()) {
      const slot = slots[i]
      // The OS took the lens: the images go again once it's back (they aren't marked sent).
      if (!slot || this.paused) return
      const png = tilePng(tile)
      bytes += png.length
      const result = await withTimeout(
        this.bridge.updateImageRawData(
          new ImageRawDataUpdate({
            containerID: slot.id,
            containerName: slot.name,
            imageData: Array.from(png),
          }),
        ),
      ).catch((error: unknown) => (error instanceof Error ? error.message : String(error)))
      if (result !== ImageRawDataUpdateResult.success) {
        console.warn(`[soba] image ${i} not shown (${result}); showing the full text instead`)
        this.imagesFailedAt = Date.now()
        // Redraw this view as text (unless something newer is already waiting).
        this.pending ??= view
        return
      }
    }
    this.sentImages = key
    const ms = Math.round(performance.now() - started)
    console.info(
      `[soba] ${view.picture ? 'chart' : `icon ${view.icon}`}: ${tiles.length} tiles, ${bytes} bytes, ${ms} ms`,
    )
  }
}

/** The image containers' geometry as a key: the same key means the same page layout. */
const layoutKey = (slots: Slot[]) => slots.map((s) => `${s.x},${s.y},${s.width},${s.height}`).join(';')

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
