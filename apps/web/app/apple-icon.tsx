import { ImageResponse } from 'next/og'

export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

/** Home-screen icon: the lit lens, three lines of green light on black glass. */
export default function AppleIcon() {
  const line = (width: number, opacity: number) => (
    <div style={{ width, height: 16, borderRadius: 8, background: '#7dffb4', opacity }} />
  )
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 14,
        paddingLeft: 40,
        background: '#010604',
      }}
    >
      {line(96, 1)}
      {line(64, 0.7)}
      {line(38, 0.4)}
    </div>,
    size,
  )
}
