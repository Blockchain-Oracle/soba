import type { ReactNode } from 'react'

/*
 * A message from @soba1_bot as Telegram shows it: the picture the server draws (1200 × 630, the real renderer
 * with sample numbers), its caption, and the inline buttons under the bubble. Captions take **bold**, as the
 * bot's HTML does.
 */

function Bold({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed split of one line
          <strong key={i} className="font-semibold text-fd-foreground">
            {p.slice(2, -2)}
          </strong>
        ) : (
          p
        ),
      )}
    </>
  )
}

export function TgMessage({
  src,
  alt,
  caption = [],
  buttons = [],
  title,
}: {
  src: string
  alt: string
  caption?: string[]
  buttons?: string[][]
  /** A mono line above the message: which panel or command this is. */
  title?: string
}) {
  return (
    <figure className="not-prose m-0 flex flex-col gap-2">
      {title ? <div className="label-mono">{title}</div> : null}
      <div className="overflow-hidden rounded-[18px] rounded-bl-[6px] border border-fd-border bg-fd-card shadow-[0_18px_40px_-28px_rgb(0_0_0/0.6)]">
        {/* biome-ignore lint/performance/noImgElement: a static export; the cards are pre-sized */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="block aspect-[1200/630] h-auto w-full"
        />
        {caption.length ? (
          <figcaption className="space-y-0.5 px-3.5 pt-2.5 pb-3 text-[13.5px] leading-snug text-fd-muted-foreground">
            {caption.map((line) => (
              <p key={line} className="m-0">
                <Bold text={line} />
              </p>
            ))}
          </figcaption>
        ) : null}
      </div>
      {buttons.map((row) => (
        <div key={row.join('|')} className="grid auto-cols-fr grid-flow-col gap-1.5">
          {row.map((b) => (
            <span
              key={b}
              className="flex h-9 items-center justify-center truncate rounded-[10px] bg-fd-secondary px-2 text-[13px] font-medium text-fd-foreground"
            >
              {b}
            </span>
          ))}
        </div>
      ))}
    </figure>
  )
}

/** Messages side by side on a wide page, one under the other on a phone. */
export function TgChat({ children }: { children: ReactNode }) {
  return <div className="not-prose my-8 grid items-start gap-x-6 gap-y-10 md:grid-cols-2">{children}</div>
}
