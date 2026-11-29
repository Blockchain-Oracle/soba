/** The 相 strokes on a 64 grid, the same as the app's mark (packages/brand). */
const STROKES = [
  'M9.5 22.5H28.5',
  'M19 11V53',
  'M18.5 24.5C16.5 31 13.5 36.5 9.5 41',
  'M19.5 26.5C22.5 29.5 25.5 32.5 28 35.5',
  'M38 13H52A2.5 2.5 0 0 1 54.5 15.5V48.5A2.5 2.5 0 0 1 52 51H38A2.5 2.5 0 0 1 35.5 48.5V15.5A2.5 2.5 0 0 1 38 13Z',
  'M35.5 26H54.5',
  'M35.5 38.5H54.5',
]

/**
 * Sōba's mark, as the app draws it (apps/web/components/brand/logo.tsx): 相, from 相場 (the market
 * price), in deep ink on a pale mint tile, the same in both themes. A faint inner edge keeps the tile
 * visible on the light theme.
 */
export function SobaMark({ width = 28, className = '' }: { width?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={width} height={width} aria-hidden className={className}>
      <rect width="64" height="64" rx="15" fill="#e3f1e9" />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="14"
        fill="none"
        stroke="#1c2523"
        strokeOpacity="0.12"
        strokeWidth="2"
      />
      <g fill="none" stroke="#1c2523" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round">
        {STROKES.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  )
}
