import { BRAND, markDocument } from '@soba/brand'
import { VENUES } from '@soba/core'
import { ImageResponse } from 'next/og'
import { coinPrice } from '@/lib/format'
import { parseShare } from '@/lib/share'

const MARK = `data:image/svg+xml,${encodeURIComponent(markDocument(64))}`
const SIZE = { width: 1200, height: 630 }
const UP = '#52db9c'
const DOWN = '#f8535a'
const PRACTICE = '#a78bfa'

/**
 * A P/L share card (R6-9), 1200×630: the stage the share image uses (green
 * light from below), the coin, side and leverage, the return in big type,
 * entry → now, and where it was traded. Practice says so. No money amounts.
 */
export function GET(request: Request) {
  const share = parseShare(new URL(request.url).searchParams)
  if (!share) return new Response('Not a share card', { status: 400 })
  const up = share.pct >= 0
  const pct = `${up ? '+' : ''}${share.pct.toFixed(share.pct >= 100 || share.pct <= -100 ? 0 : 1)}%`
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 64,
        color: '#eef4f1',
        background: `radial-gradient(80% 60% at 75% 110%, ${up ? 'rgba(82,219,156,0.28)' : 'rgba(248,83,90,0.24)'} 0%, rgba(0,0,0,0) 70%), linear-gradient(180deg, #030504 0%, #0d1514 45%, ${BRAND.fog} 100%)`,
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 700 }}>
          {/* biome-ignore lint/performance/noImgElement: ImageResponse draws plain elements, not next/image. */}
          <img src={MARK} width={56} height={28} alt="" />
          Sōba
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 26, color: '#a3b2ad' }}>
          {VENUES[share.app].name}
          {share.mode === 'test' && (
            <div
              style={{
                display: 'flex',
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: 22,
                color: PRACTICE,
                background: 'rgba(167,139,250,0.14)',
              }}
            >
              Practice
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 40, fontWeight: 600 }}>
          {/* A light disc, so dark marks (ETH) read on the dark stage. */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 64,
              height: 64,
              borderRadius: 999,
              background: '#eef2f1',
            }}
          >
            {/* biome-ignore lint/performance/noImgElement: ImageResponse draws plain elements, not next/image. */}
            <img
              src={`https://app.hyperliquid.xyz/coins/${encodeURIComponent(share.coin)}.svg`}
              width={48}
              height={48}
              alt=""
              style={{ borderRadius: 999 }}
            />
          </div>
          {share.coin}
          <span style={{ color: share.side === 'long' ? UP : DOWN }}>
            {share.side === 'long' ? 'Long' : 'Short'}
          </span>
          <span style={{ color: '#a3b2ad' }}>{share.leverage}x</span>
        </div>
        <div
          style={{ fontSize: 168, fontWeight: 800, letterSpacing: -6, lineHeight: 1, color: up ? UP : DOWN }}
        >
          {pct}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 56, fontSize: 26 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: '#7f8f8a', fontSize: 20 }}>Entry</span>
            {coinPrice(share.entry, true)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ color: '#7f8f8a', fontSize: 20 }}>Now</span>
            {coinPrice(share.mark, true)}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            padding: '14px 22px',
            borderRadius: 14,
            background: BRAND.lensGround,
            color: BRAND.lens,
            fontSize: 22,
            fontFamily: 'monospace',
          }}
        >
          Trading at a glance on Even G2 · usesoba.xyz
        </div>
      </div>
    </div>,
    SIZE,
  )
}
