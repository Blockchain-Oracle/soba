import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteHeader } from '@/components/landing/site-header'
import { SiteFooter } from '@/components/site-footer'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = { title: 'Terms' }

const sections = [
  {
    title: 'What Sōba is',
    body: 'Sōba shows the trading and wallet accounts you connect on your Even G2 glasses, on usesoba.xyz and in Telegram, and sends the orders you confirm to those accounts. Your exchanges, Hyperliquid, Polymarket and your wallets hold your money and carry out your trades under their own terms. Sōba never holds your funds and never withdraws or sends money out of your accounts.',
  },
  {
    title: 'You decide every trade',
    body: 'Every order is shown to you as a read-back with its numbers before it is sent, and is sent only when you confirm it. You are responsible for the orders you confirm and the shortcuts you turn on. Markets move: prices, fills, fees and liquidation levels come from your apps and can change between the read-back and the fill.',
  },
  {
    title: 'No financial advice',
    body: 'Sōba shows information and carries out your instructions. Nothing it shows, including Ask Sōba’s answers, market context and trade calls from Telegram, is financial, investment or tax advice.',
  },
  {
    title: 'Keys and practice accounts',
    body: 'Connect exchange keys that can read and trade only: Sōba refuses keys that can withdraw. Practice (Testnet and Demo) uses each app’s own practice money. Try lends you practice accounts Sōba owns, for a limited time, and resets them.',
  },
  {
    title: 'Availability',
    body: 'Sōba depends on your apps’ APIs, Even Realities’ platform and your connection, and may be unavailable or delayed. It is provided as is, without warranties, and to the extent the law allows Sōba is not liable for losses from trading, outages or third-party services.',
  },
  {
    title: 'Your account',
    body: 'You can disconnect apps, unlink your glasses or Telegram, or delete your account in Settings at any time. These terms may change; the current version is always on this page.',
  },
]

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="stage">
        <div className="mx-auto max-w-2xl px-6 pt-36 pb-24 text-on-stage">
          <h1 className="text-4xl font-semibold">Terms</h1>
          {sections.map(({ title, body }) => (
            <section key={title} className="mt-8">
              <h2 className="text-lg font-semibold">{title}</h2>
              <p className="mt-2 leading-relaxed text-on-stage-dim">{body}</p>
            </section>
          ))}
          <p className="mt-8 text-sm text-muted-ink">
            See also the{' '}
            <Link href={ROUTES.privacy} className="underline">
              privacy notice
            </Link>
            .
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
