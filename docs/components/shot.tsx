import { ImageZoom } from 'fumadocs-ui/components/image-zoom'
import type { ReactNode } from 'react'

/** A full-screen desktop capture of the website (1920 × 1080), framed like a browser window, zoomable. */
export function Shot({
  src,
  alt,
  caption,
  url = 'usesoba.xyz/app',
  eager = false,
  className = 'my-8',
}: {
  src: string
  alt: string
  caption?: ReactNode
  /** The address shown in the window bar. */
  url?: string
  eager?: boolean
  className?: string
}) {
  return (
    <figure className={`not-prose ${className}`}>
      <div className="overflow-hidden rounded-[14px] border border-fd-border bg-sunken shadow-[var(--shadow-lg)]">
        <div className="flex h-8 items-center gap-1.5 border-b border-fd-border bg-surface px-3.5">
          <span className="size-2.5 rounded-full bg-fd-foreground/15" />
          <span className="size-2.5 rounded-full bg-fd-foreground/15" />
          <span className="size-2.5 rounded-full bg-fd-foreground/15" />
          <span className="ms-3 flex h-5 items-center rounded-md bg-fd-muted px-2.5 font-mono text-[11px] text-fd-muted-foreground">
            {url}
          </span>
        </div>
        <ImageZoom
          src={src}
          alt={alt}
          width={1920}
          height={1080}
          loading={eager ? 'eager' : 'lazy'}
          className="m-0 block h-auto w-full"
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

/** Two captures side by side on a wide page (a before and after, two tabs of one screen). */
export function Shots({ children }: { children: ReactNode }) {
  return <div className="not-prose my-8 grid gap-6 lg:grid-cols-2 [&>figure]:my-0">{children}</div>
}
