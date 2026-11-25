import { ImageResponse } from 'next/og'

export const alt = 'Sōba: your trading session on Even G2 glasses'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/**
 * The share image: the stage (green light from the lower right) with the
 * promise and a lens showing the kind of line Sōba puts on the glasses.
 */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        color: '#ffffff',
        background: 'radial-gradient(132% 133% at 95% 121%, #0f5a3c 18%, #08110d 100%)',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 34, fontWeight: 700 }}>
        <div
          style={{
            width: 64,
            height: 32,
            borderRadius: 8,
            background: '#010604',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 4,
            paddingLeft: 10,
          }}
        >
          <div style={{ width: 30, height: 4, borderRadius: 2, background: '#7dffb4' }} />
          <div style={{ width: 20, height: 4, borderRadius: 2, background: '#7dffb4', opacity: 0.7 }} />
          <div style={{ width: 12, height: 4, borderRadius: 2, background: '#7dffb4', opacity: 0.4 }} />
        </div>
        Sōba
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ fontSize: 68, fontWeight: 700, letterSpacing: -2, lineHeight: 1.08, maxWidth: 860 }}>
          Your trading session on your glasses
        </div>
        <div style={{ fontSize: 30, color: '#a8b8b0' }}>
          Positions, bets and risk at a glance. Act with a tap.
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          alignSelf: 'flex-start',
          padding: '22px 28px',
          borderRadius: 18,
          background: '#010604',
          color: '#7dffb4',
          fontSize: 26,
          fontFamily: 'monospace',
        }}
      >
        <div>Sōba · LIVE</div>
        <div style={{ opacity: 0.75 }}>ETH short · liq 18% away</div>
      </div>
    </div>,
    size,
  )
}
