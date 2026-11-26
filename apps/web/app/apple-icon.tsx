import { iconSvg } from '@soba/brand'
import { ImageResponse } from 'next/og'

export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

/** Home-screen icon: the brand's lit lens, square (the phone rounds the corners). */
export default function AppleIcon() {
  const src = `data:image/svg+xml,${encodeURIComponent(iconSvg({ rounded: false, title: false }))}`
  return new ImageResponse(
    // biome-ignore lint/performance/noImgElement: ImageResponse draws plain elements, not next/image.
    <img src={src} width={size.width} height={size.height} alt="" />,
    size,
  )
}
