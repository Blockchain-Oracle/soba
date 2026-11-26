import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * Monotone cubic interpolation (Fritsch–Carlson): a smooth line through the
 * points that never overshoots the data, so a flat stretch stays flat.
 */
function smoothPath(points: [number, number][]): string {
  const n = points.length
  if (n === 0) return ''
  if (n === 1) return `M${points[0]![0]},${points[0]![1]}`
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    dx.push(x1 - x0)
    slope.push((y1 - y0) / (x1 - x0 || 1))
  }
  const tangent: number[] = [slope[0]!]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1]!
    const b = slope[i]!
    tangent.push(
      a * b <= 0
        ? 0
        : (3 * (dx[i - 1]! + dx[i]!)) / ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b),
    )
  }
  tangent.push(slope[n - 2]!)
  let d = `M${points[0]![0]},${points[0]![1]}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    const h = dx[i]! / 3
    d += ` C${x0 + h},${y0 + tangent[i]! * h} ${x1 - h},${y1 - tangent[i + 1]! * h} ${x1},${y1}`
  }
  return d
}

/**
 * A small trend line with a soft fill. Colour by direction (first point to
 * last): up green, down red. Fewer than two points draws nothing.
 */
export function Sparkline({
  values,
  width = 96,
  height = 32,
  className,
  label,
}: {
  values: (number | null)[]
  width?: number
  height?: number
  className?: string
  /** Spoken summary, e.g. "Value over the last day, up 2%". Decorative when absent. */
  label?: string
}) {
  const id = useId()
  const series = values.filter((v): v is number => v !== null && Number.isFinite(v))
  if (series.length < 2) return null
  const min = Math.min(...series)
  const max = Math.max(...series)
  const span = max - min || 1
  const pad = 2
  const points = series.map(
    (v, i) =>
      [(i / (series.length - 1)) * width, pad + (1 - (v - min) / span) * (height - pad * 2)] as [
        number,
        number,
      ],
  )
  const line = smoothPath(points)
  const up = series[series.length - 1]! >= series[0]!
  const color = up ? 'var(--soba-up)' : 'var(--soba-down)'
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('shrink-0 overflow-visible', className)}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
