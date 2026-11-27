import type { CSSProperties } from 'react'

/*
 * The apps and services Sōba works with, as an endless row with faded edges and a slow drift, on one CSS
 * keyframe (no animation library). Real marks as small app icons, the way the website lists your apps; hover
 * pauses the row.
 */

export type Brand = { name: string; logo?: string; tile?: boolean }

function src(name: string) {
  return name.includes('.') ? `/logos/${name}` : `/logos/${name}.svg`
}

/** One brand's real mark (a file in public/logos), as a rounded app icon; also used inline in tables. */
export function Logo({ name, size = 18, tile = false }: { name: string; size?: number; tile?: boolean }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[26%] align-[-0.28em] ring-1 ring-fd-border"
      style={{ width: size, height: size, background: tile ? '#fff' : 'var(--raised)' }}
    >
      {/* biome-ignore lint/performance/noImgElement: a static export; the marks are tiny pre-sized files */}
      <img
        src={src(name)}
        alt=""
        width={size}
        height={size}
        className="block object-contain"
        style={{ width: tile ? size * 0.66 : size, height: tile ? size * 0.66 : size }}
      />
    </span>
  )
}

function Mark({ brand }: { brand: Brand }) {
  return (
    <span className="flex shrink-0 items-center gap-2.5 text-body">
      {brand.logo ? <Logo name={brand.logo} size={30} tile={brand.tile} /> : null}
      <span className="text-[14px] font-medium whitespace-nowrap">{brand.name}</span>
    </span>
  )
}

export function LogoCloud({ brands, seconds = 50 }: { brands: Brand[]; seconds?: number }) {
  return (
    <div
      className="not-prose group overflow-hidden py-4 [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]"
      aria-label={brands.map((b) => b.name).join(', ')}
      role="img"
    >
      <div
        className="flex w-max group-hover:[animation-play-state:paused] motion-safe:animate-[marquee_var(--marquee)_linear_infinite]"
        style={{ '--marquee': `${seconds}s` } as CSSProperties}
      >
        {[0, 1].map((copy) => (
          <div key={copy} className="flex gap-10 pe-10" aria-hidden={copy === 1}>
            {brands.map((b) => (
              <Mark key={b.name} brand={b} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
