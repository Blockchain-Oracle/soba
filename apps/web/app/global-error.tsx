'use client'

import { BRAND } from '@soba/brand'

/** Last resort when the root layout itself fails: plain HTML in the brand's colours, no app styles. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong · Sōba</title>
      </head>
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          display: 'grid',
          placeItems: 'center',
          minHeight: '100vh',
          margin: 0,
          background: BRAND.page,
          color: BRAND.accent,
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 28 }}>Something went wrong</h1>
          <p style={{ opacity: 0.7 }}>Your accounts are untouched.</p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 16,
              padding: '12px 16px',
              border: 0,
              borderRadius: 12,
              background: BRAND.accent,
              color: BRAND.ink,
              font: 'inherit',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  )
}
