import { iconSvg } from '@soba/brand'

export const contentType = 'image/svg+xml'

/** The favicon, drawn by the brand package (the same mark as the home-screen icon and share image). */
export default function Icon() {
  return new Response(iconSvg(), { headers: { 'Content-Type': contentType } })
}
