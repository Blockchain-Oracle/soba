import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono, Public_Sans } from 'next/font/google'
import type { ReactNode } from 'react'
import { MotionProvider } from '@/components/motion-provider'
import { SITE_ORIGIN } from '@/lib/config'
import { THEME_BOOT } from '@/lib/theme'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })
/** The lens's face on the website: the closest open match to the G2 firmware font (Lens 3.0 canvas). */
const lensFont = Public_Sans({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-lens',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: { default: 'Sōba: your trading session at a glance', template: '%s · Sōba' },
  description:
    'Hyperliquid, Polymarket and your exchanges on Even G2 glasses. See what matters, tap to act, with a read-back first.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // The top of each look, where the header sits.
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#030504' },
    { media: '(prefers-color-scheme: light)', color: '#f8faf9' },
  ],
  colorScheme: 'dark light',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Dark by default; a saved light choice is applied by THEME_BOOT before paint.
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${geist.variable} ${geistMono.variable} ${lensFont.variable}`}
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant script, no user input */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:bg-surface focus:px-4 focus:py-3 focus:text-ink focus:shadow-lg"
        >
          Skip to content
        </a>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  )
}
