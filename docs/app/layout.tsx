import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono, Public_Sans } from 'next/font/google'
import { Provider } from '@/components/provider'
import { OG, SITE } from '@/lib/site'
import './global.css'

// The app's faces: Geist for reading and titles, Geist Mono for amounts and labels, Public Sans for the lens.
const sans = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' })
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' })
const lens = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-public-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.title} · ${SITE.tagline}`, template: `%s · ${SITE.title}` },
  description: SITE.description,
  applicationName: SITE.title,
  openGraph: {
    siteName: SITE.title,
    type: 'website',
    images: [{ url: '/og/home.png', width: OG.width, height: OG.height }],
  },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f7f9' },
    { media: '(prefers-color-scheme: dark)', color: '#030504' },
  ],
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable} ${lens.variable} font-sans`}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col">
        <Provider>{children}</Provider>
      </body>
    </html>
  )
}
