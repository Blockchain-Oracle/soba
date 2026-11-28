import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteHeader } from '@/components/landing/site-header'
import { SiteFooter } from '@/components/site-footer'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = { title: 'Privacy' }

const sections = [
  {
    title: 'Your account and connected apps',
    body: 'Sōba stores your sign-in details, linked devices, wallet addresses and the accounts you connect. It reads balances and positions to show your portfolio and records activity so you can see what happened. Exchange credentials and trading keys are encrypted in storage.',
  },
  {
    title: 'Sōba on your G2',
    body: 'The Sōba plugin in the Even Realities app asks for three permissions. Network: it talks only to api.usesoba.xyz, to show your accounts and send the actions you confirm. Glasses microphone, and the phone microphone if you choose it for voice: audio is captured only while you hold the temple, streamed to Sōba and on to ElevenLabs for transcription, and not stored. The words heard are used to answer that one request. The plugin holds no keys; it remembers its link to your account on the phone until you unlink.',
  },
  {
    title: 'Telegram and Ask Sōba',
    body: 'Linking Telegram lets Sōba deliver the alerts and receipts you choose. When you allow call reading, Sōba sends call text or images to OpenAI to extract trade details. It keeps the resulting ticket and its status. You can change consent with /privacy in the bot. Spoken requests use ElevenLabs for transcription. Ask Sōba uses OpenAI to interpret requests.',
  },
  {
    title: 'Wallets and service providers',
    body: 'Your wallet or exchange receives requests for the account you connect. Wallet connections may use TON Connect or WalletConnect. Sōba uses Nansen for supported wallet insights and alerts. Your email provider receives sign-in messages when you choose an email code.',
  },
  {
    title: 'Your choices',
    body: 'You can disconnect an app, unlink your glasses or Telegram, or delete your Sōba account in Settings. To revoke an exchange key or a wallet approval at its source, use the exchange or wallet where you granted it. Transactions already recorded on a public blockchain remain public.',
  },
]

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="stage">
        <div className="mx-auto max-w-2xl px-6 pt-36 pb-24 text-on-stage">
          <h1 className="text-4xl font-semibold">Privacy</h1>
          {sections.map(({ title, body }) => (
            <section key={title} className="mt-8">
              <h2 className="text-lg font-semibold">{title}</h2>
              <p className="mt-2 leading-relaxed text-on-stage-dim">{body}</p>
            </section>
          ))}
          <Link href={ROUTES.settings} className="mt-8 inline-block underline">
            Open account settings
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
