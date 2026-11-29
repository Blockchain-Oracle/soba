import { BRAND, markDocument } from '@soba/brand'
import { ImageResponse } from 'next/og'

export const alt = 'Sōba: your trading session on Even G2 glasses'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const MARK = `data:image/svg+xml,${encodeURIComponent(markDocument(64))}`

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
        color: '#e8f3ee',
        background: `radial-gradient(90% 70% at 72% 105%, rgba(58,70,68,0.85) 0%, rgba(58,70,68,0) 70%), linear-gradient(180deg, #030504 0%, #0e1716 30%, #1a2422 46%, ${BRAND.fog} 80%, #323f3c 100%)`,
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 34, fontWeight: 700 }}>
        {/* biome-ignore lint/performance/noImgElement: ImageResponse draws plain elements, not next/image. */}
        <img src={MARK} width={48} height={48} alt="" />
        Sōba
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ fontSize: 68, fontWeight: 700, letterSpacing: -2, lineHeight: 1.08, maxWidth: 860 }}>
          Your trading session on your glasses
        </div>
        <div style={{ fontSize: 30, color: '#a3b2ad' }}>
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
          background: BRAND.lensGround,
          color: BRAND.lens,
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
