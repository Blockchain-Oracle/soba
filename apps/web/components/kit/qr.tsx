import { qrSvg } from '@soba/brand'
import { useMemo } from 'react'
import { cn } from '@/lib/utils'

/**
 * Sōba's branded QR code (rounded dots, violet eyes, the lens mark in the
 * middle), on a white plate in both themes: scanners need dark on light.
 */
export function BrandQR({ value, label, className }: { value: string; label: string; className?: string }) {
  const svg = useMemo(() => qrSvg(value), [value])
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        'aspect-square rounded-md bg-white p-2 shadow-xs ring-1 ring-hairline [&>svg]:size-full',
        className,
      )}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own SVG, generated from the link it encodes
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
