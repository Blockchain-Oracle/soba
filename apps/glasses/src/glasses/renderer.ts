import {
  CreateStartUpPageContainer,
  type EvenAppBridge,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  RebuildPageContainer,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { GLASSES_TIMING, type GlassView, LENS } from '@soba/core'
import {
  CAPTURE_ID,
  type FrameText,
  frameOf,
  HEADER_ID,
  type LensFrame,
  textOnlyView,
} from '@soba/glass-format/frame'
import { tilePng } from '@soba/glass-format/pictures'
import { imageContainer, type LensMenu, menuObject, pretextMeasure, textContainer } from './layout'

/** The boxes that name the screen (its title and its hint): when they're unchanged, it's the same screen. */
const SCREEN_IDS = new Set<number>([HEADER_ID, CAPTURE_ID])

/**
 * Lens 3.0 (Codex review): on the same screen, images go out at most this often. A big number
 * or a gauge that crosses a step every second would otherwise flood the link (a full image takes
 * ~800 ms); the text twin beside it keeps ticking.
 */
const IMAGE_GAP_MS = 2_000

/**
 * Owns the glasses page and keeps Bluetooth traffic low.
 * Measured on hardware: a page rebuild costs ~165 ms whatever its size, a text
 * upgrade ~83 ms per container. A rebuild also drops the input container while
 * it runs (a gesture then is lost), so new values on the same screen are always
 * upgraded in place, box by box, and only a new page (another screen, a moved
 * selection outline, a new menu) or more than GLASSES_TIMING.maxInPlaceUpgrades
 * changed boxes rebuilds. Renders coalesce: if a new view arrives while one is
 * being drawn, the drawing stops at the next box and only the latest is drawn next.
 *
 * Every view is drawn from its frame plan (glass-format `frameOf`): today's
 * classic frame or a Lens 3.0 template. Images go after the text, only those
 * that changed; if the glasses refuse one, the view is drawn as its text twin
 * for LENS.pictureRetryMs.
 */
export class Renderer {
  private started = false
  private drawn = new Map<number, FrameText>()
  /** The page's geometry now (its boxes, outlines and image containers). Changing it is a new page. */
  private layout = ''
  /** The menu as last sent (who's wearing, and what Pause and the network switch say). */
  private menu: string | null = null
  /** What each image container shows now, by id (cleared by a rebuild). */
  private sentImages = new Map<number, string>()
  private lastImagesAt = 0
  private imagesTimer: ReturnType<typeof setTimeout> | null = null
  /** When the glasses last refused an image. */
  private imagesFailedAt = 0
  private pending: GlassView | null = null
  private last: GlassView | null = null
  private drawing = false
  /** The OS menu or exit dialog is over our page: no writes until it's gone. */
  private paused = false

  constructor(
    private readonly bridge: EvenAppBridge,
    private readonly getMenu: () => LensMenu,
    /** A view was drawn whole: `shown` as it is on the lens (its text twin instead of refused images), `asked` as given. */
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

  /** The OS takes the lens: a draw under way stops at its next box, and nothing more goes out. */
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
    this.sentImages.clear()
    if (this.imagesTimer) clearTimeout(this.imagesTimer)
    this.imagesTimer = null
  }

  private async loop(): Promise<void> {
    this.drawing = true
    try {
      while (this.pending && !this.paused) {
        const asked = this.pending
        this.pending = null
        const images = Date.now() - this.imagesFailedAt > LENS.pictureRetryMs
        const frame = frameOf(asked, pretextMeasure, { images })
        // What the lens really shows: the text twin when images were refused or the template fell back.
        const shown = frame.textOnly ? textOnlyView(asked) : asked
        try {
          // Only a draw that reached its last box counts: one cut short isn't on the lens.
          if (await this.draw(frame, asked)) {
            this.last = asked
            this.onDrawn(shown, asked)
          } else this.pending ??= asked
        } catch (error) {
          console.error('[soba] render failed', error instanceof Error ? error.message : String(error))
          // Treat the page as lost: the next draw creates it again (or rebuilds it if it's still
          // there), instead of retrying a rebuild on a page that may no longer exist.
          this.drawn.clear()
          this.started = false
          this.sentImages.clear()
        }
      }
    } finally {
      this.drawing = false
    }
  }

  /** Draws the frame; false when it stopped part way for a newer view or the OS overlay. */
  private async draw(frame: LensFrame, view: GlassView): Promise<boolean> {
    // Not finished: the boxes left go out with the next draw (tracked box by box).
    if (!(await this.drawText(frame))) return false
    // Images go last: the text is complete first, and a failed image leaves it whole. A newer view
    // on another page (a swipe to another screen) goes first and sends its own; one on the same page
    // (a price tick, every second) doesn't hold them back, or they'd never be sent.
    // Cut short by a newer view, the frame isn't whole: it doesn't count as drawn.
    if (frame.images.length && !this.pending) return this.drawImages(frame, view)
    return true
  }

  private async drawText(frame: LensFrame): Promise<boolean> {
    const next = frame.texts
    const access = this.getMenu()
    const menuKey = JSON.stringify(access)
    const changed = next.filter((item) => {
      const prev = this.drawn.get(item.id)
      return !prev || prev.content !== item.content || prev.brightness !== item.brightness
    })
    // A new page geometry (other boxes, a moved outline, other image containers) is a new page.
    // A new menu (Pause became Resume, Practice became Real) is a new page too: the OS keeps the old one.
    const layoutChanged = this.started && (frame.geometry !== this.layout || menuKey !== this.menu)
    if (changed.length === 0 && this.started && !layoutChanged) return true
    if (this.paused) return false

    if (!this.started) {
      this.started = true
      const result = await withTimeout(
        this.bridge.createStartUpPageContainer(
          new CreateStartUpPageContainer({
            containerTotalNum: next.length + frame.images.length,
            textObject: next.map(textContainer),
            ...(frame.images.length ? { imageObject: frame.images.map(imageContainer) } : {}),
            menuObject: menuObject(access),
          }),
        ),
      )
      if (result === 0) {
        this.remember(frame, access)
        this.onRelayout()
        return true
      }
      // The page already exists (WebView reload, Android resume): take it over.
      console.warn(`[soba] startup page exists (code ${result}); rebuilding`)
      await this.rebuild(frame, access)
      return true
    }

    // The same screen with new values (a price tick on Home changes up to five boxes): never
    // rebuild for it, so the input container is always there for a swipe. A rebuild is for a new
    // page (another hint or title, a moved outline), where it's faster than many upgrades.
    const sameScreen =
      !layoutChanged &&
      this.drawn.size === next.length &&
      next.every((item) => !SCREEN_IDS.has(item.id) || this.drawn.get(item.id)?.content === item.content)
    if (
      sameScreen ||
      (!layoutChanged &&
        changed.length <= GLASSES_TIMING.maxInPlaceUpgrades &&
        this.drawn.size === next.length)
    ) {
      // One at a time: the bridge must never see two writes at once.
      for (const item of changed) {
        // A newer view (the wearer's swipe) is waiting: stop here and draw that instead. What's on
        // the lens is tracked box by box, so the next draw upgrades whatever is still out of date.
        if (this.pending || this.paused) return false
        const ok = await withTimeout(
          this.bridge.textContainerUpgrade(
            new TextContainerUpgrade({
              containerID: item.id,
              containerName: item.name,
              content: item.content || ' ',
              textColor: item.brightness,
            }),
          ),
        )
        if (!ok) throw new Error('textContainerUpgrade returned false')
        this.drawn.set(item.id, item)
        if (item.id === CAPTURE_ID) this.onRelayout()
      }
      return true
    }

    await this.rebuild(frame, access)
    return true
  }

  private async rebuild(frame: LensFrame, access: LensMenu): Promise<void> {
    const ok = await withTimeout(
      this.bridge.rebuildPageContainer(
        new RebuildPageContainer({
          containerTotalNum: frame.texts.length + frame.images.length,
          textObject: frame.texts.map(textContainer),
          ...(frame.images.length ? { imageObject: frame.images.map(imageContainer) } : {}),
          menuObject: menuObject(access),
        }),
      ),
    )
    if (!ok) throw new Error('rebuildPageContainer returned false')
    this.remember(frame, access)
    this.onRelayout()
  }

  private remember(frame: LensFrame, access: LensMenu): void {
    this.drawn = new Map(frame.texts.map((item) => [item.id, item]))
    this.layout = frame.geometry
    this.menu = JSON.stringify(access)
    // A new page starts with empty image containers.
    this.sentImages.clear()
  }

  /**
   * The frame's images that changed, one at a time (the bridge must never see two writes at
   * once). On the same page, at most once per IMAGE_GAP_MS; the rest wait for the next window.
   */
  private async drawImages(frame: LensFrame, view: GlassView): Promise<boolean> {
    if (this.layout !== frame.geometry) return true
    const stale = frame.images.filter((img) => this.sentImages.get(img.id) !== img.key)
    if (!stale.length) return true
    const fresh = stale.length === frame.images.length && this.sentImages.size === 0
    // A read-back's big numbers are its terms: they never wait, or a tap could confirm what isn't shown yet.
    const urgent = view.layout?.kind === 'review' || view.layout?.kind === 'ladder'
    const wait = IMAGE_GAP_MS - (Date.now() - this.lastImagesAt)
    if (!fresh && !urgent && wait > 0) {
      // A value crossed a step on the same page: send it in the next window, with whatever is newest then.
      this.imagesTimer ??= setTimeout(() => {
        this.imagesTimer = null
        // Never redraw an older view over one that is already waiting.
        const next = this.pending ?? this.last
        if (next) this.show(next)
      }, wait)
      return true
    }
    const started = performance.now()
    let bytes = 0
    let sent = 0
    for (const img of stale) {
      // The OS took the lens, or a newer view is waiting (a swipe): stop here once this batch has
      // made progress, so price ticks every second can't starve the images. They're tracked one
      // by one, and the next draw sends only what is still out of date.
      if (this.paused || (this.pending && sent > 0)) return false
      const png = tilePng({ x: img.x, y: img.y, width: img.width, height: img.height, fb: img.draw() })
      bytes += png.length
      const result = await withTimeout(
        this.bridge.updateImageRawData(
          new ImageRawDataUpdate({
            containerID: img.id,
            containerName: img.name,
            imageData: Array.from(png),
          }),
        ),
      ).catch((error: unknown) => (error instanceof Error ? error.message : String(error)))
      if (result !== ImageRawDataUpdateResult.success) {
        console.warn(`[soba] image ${img.name} not shown (${result}); showing the text instead`)
        this.imagesFailedAt = Date.now()
        // Redraw this view as text (unless something newer is already waiting).
        this.pending ??= view
        return false
      }
      this.sentImages.set(img.id, img.key)
      sent++
    }
    this.lastImagesAt = Date.now()
    console.info(
      `[soba] ${view.layout?.kind ?? (view.picture ? 'chart' : `icon ${view.icon}`)}: ${stale.length} images, ${bytes} bytes, ${Math.round(performance.now() - started)} ms`,
    )
    return true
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
