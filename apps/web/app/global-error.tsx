'use client'

/** Last resort when the root layout itself fails: plain HTML, no app styles. */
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
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 28 }}>Something went wrong</h1>
          <p style={{ color: '#5c6762' }}>Your accounts are untouched.</p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 16, padding: '12px 16px', borderRadius: 12 }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  )
}
