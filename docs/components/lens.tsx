import type { ReactNode } from 'react'

/*
 * The lens, as the wearer sees it: a real G2 frame (576 × 288, captured from the Even Hub simulator running
 * Sōba's plugin) on black glass with the phosphor's soft bloom. The capture is green light on black, so it is
 * blended with `screen`: its black becomes the glass. No phone mock-ups here; Sōba lives on the glasses.
 */

type Gesture = 'Tap' | 'Double-tap' | 'Hold' | 'Swipe up' | 'Swipe down' | 'Swipe' | 'Say' | 'Wait'

const GESTURE_MARK: Record<Gesture, string> = {
  Tap: '▶',
  'Double-tap': '×',
  Hold: '≡',
  'Swipe up': '↑',
  'Swipe down': '↓',
  Swipe: '↕',
  Say: '●',
  Wait: '…',
}

export function Lens({
  src,
  alt,
  caption,
  label,
  eager = false,
  className = '',
  size = 'md',
}: {
  src: string
  alt: string
  caption?: ReactNode
  /** A mono line above the glass: what screen this is. */
  label?: string
  eager?: boolean
  className?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const max = size === 'lg' ? 'max-w-[44rem]' : size === 'sm' ? 'max-w-[22rem]' : 'max-w-[34rem]'
  return (
    <figure className={`not-prose mx-auto my-8 w-full ${max} ${className}`}>
      {label ? <div className="label-mono mb-2.5 flex items-center gap-2 text-lit">{label}</div> : null}
      <div
        className="relative overflow-hidden rounded-[18px] bg-lens-ground p-[2.2%]"
        style={{ boxShadow: 'var(--lens-glow)' }}
      >
        {/* biome-ignore lint/performance/noImgElement: a static export; the frames are pre-sized */}
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="block aspect-[2/1] h-auto w-full mix-blend-screen [image-rendering:auto]"
          style={{ filter: 'drop-shadow(0 0 6px rgb(125 255 180 / 0.35))' }}
        />
        <div aria-hidden className="lens-scan pointer-events-none absolute inset-0 opacity-60" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[18px]"
          style={{
            background: 'radial-gradient(120% 90% at 30% 0%, rgb(255 255 255 / 0.05) 0%, transparent 45%)',
          }}
        />
      </div>
      {caption ? (
        <figcaption className="mt-3 text-center text-[13px] leading-snug text-fd-muted-foreground">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  )
}

/** The gesture that moves from one lens to the next: a small keycap with its mark. */
export function GestureCap({ gesture, children }: { gesture: Gesture; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-lit/30 bg-lit/[0.08] px-2.5 py-1 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap text-lit">
      <span aria-hidden>{GESTURE_MARK[gesture]}</span>
      {gesture}
      {children ? <span className="opacity-70">· {children}</span> : null}
    </span>
  )
}

export type LensStep = { src: string; alt: string; title: string; gesture?: Gesture; does?: string }

/**
 * A journey on the lens: frames one after another, joined by the gesture that moves between them. Two across on
 * a wide page, one under the other on a phone. Each frame is numbered like the figures' steps.
 */
export function LensFlow({ steps, columns = 2 }: { steps: LensStep[]; columns?: 2 | 3 }) {
  return (
    <ol
      className={`not-prose my-10 grid list-none gap-x-6 gap-y-9 p-0 sm:grid-cols-2 ${columns === 3 ? 'lg:grid-cols-3' : ''}`}
    >
      {steps.map((s, i) => (
        <li key={s.src + s.title} className="m-0 flex flex-col gap-3 p-0">
          <div className="flex items-center gap-2.5">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-lit font-mono text-[11px] font-semibold text-on-lit">
              {i + 1}
            </span>
            <span className="text-[14px] font-medium text-ink">{s.title}</span>
          </div>
          <div
            className="relative overflow-hidden rounded-[14px] bg-lens-ground p-[2.2%]"
            style={{ boxShadow: 'var(--lens-glow)' }}
          >
            {/* biome-ignore lint/performance/noImgElement: a static export; the frames are pre-sized */}
            <img
              src={s.src}
              alt={s.alt}
              loading="lazy"
              decoding="async"
              className="block aspect-[2/1] h-auto w-full mix-blend-screen"
              style={{ filter: 'drop-shadow(0 0 5px rgb(125 255 180 / 0.3))' }}
            />
            <div aria-hidden className="lens-scan pointer-events-none absolute inset-0 opacity-60" />
          </div>
          {s.gesture || s.does ? (
            <div className="flex flex-wrap items-center gap-2 text-[13px] leading-snug text-fd-muted-foreground">
              {s.gesture ? <GestureCap gesture={s.gesture} /> : null}
              {s.does ? <span>{s.does}</span> : null}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

/** The four ways to talk to the lens, as a row of keycaps with what each does. */
export function Gestures({ items }: { items: { gesture: Gesture; does: string }[] }) {
  return (
    <div className="not-prose my-6 grid gap-2 sm:grid-cols-2">
      {items.map((g) => (
        <div
          key={g.gesture}
          className="flex items-center gap-3 rounded-xl border border-fd-border bg-surface px-3.5 py-3 text-[14px] text-body"
        >
          <GestureCap gesture={g.gesture} />
          <span>{g.does}</span>
        </div>
      ))}
    </div>
  )
}
