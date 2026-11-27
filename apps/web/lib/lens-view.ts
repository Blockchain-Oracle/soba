import type { GlassView } from '@soba/core'

/**
 * A lens view of plain lines (header, up to four lines, a hint) for the pages
 * that speak in the glasses' voice: loading, not found, something broke. Plain
 * data, so server pages can build it too.
 */
export function linesView(
  headerRight: string,
  lines: { text: string; tone?: 'bright' | 'normal' | 'dim' }[],
  hint = '',
): GlassView {
  return {
    headerLeft: 'Sōba',
    headerRight,
    body: lines.slice(0, 4).map((l) => ({ text: l.text, tone: l.tone ?? 'normal' })),
    hint,
    freshness: 'live',
  }
}
