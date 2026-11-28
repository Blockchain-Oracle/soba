'use client'

import { ChevronDown } from 'lucide-react'
import { Accordion } from 'radix-ui'

const QUESTIONS = [
  {
    q: 'Do I need the glasses?',
    a: 'No. The website shows your portfolio, history and activity on its own. The glasses add the glance and the tap.',
  },
  {
    q: 'Can Sōba move my money?',
    a: 'Only the trades you confirm, and never out of your account. Exchange keys must be trade-only: Sōba asks the exchange and refuses keys that can withdraw or pay money out. Hyperliquid and Polymarket use trade-only keys you approve in your wallet, and you can revoke them any time.',
  },
  {
    q: 'Which apps work today?',
    a: 'Hyperliquid, Polymarket, Binance, Bybit, OKX and Coinbase (spot), plus Gram Wallet and Trust Wallet for balances and sends you approve in the wallet.',
  },
  {
    q: 'What is Practice?',
    a: 'Each app’s own practice account, with practice money. Polymarket and Coinbase have none. One switch moves the website and your glasses between Real and Practice.',
  },
  {
    q: 'Which glasses does it work with?',
    a: 'Even Realities G2. Add Sōba in the Even Realities app (from Even Hub, or the Beta while Even reviews it: usesoba.xyz/get), then link it once with the code it shows.',
  },
  {
    q: 'Is it free?',
    a: 'Yes. Sōba charges nothing; your apps’ own trading fees still apply.',
  },
]

/** Plain question stack (Kraken recipe): hairline rows, no card, the whole row is the control. */
export function Questions() {
  return (
    <section
      id="questions"
      aria-labelledby="questions-title"
      className="mx-auto max-w-[828px] scroll-mt-24 px-4 pt-24 pb-24 sm:pt-28 sm:pb-32"
    >
      <h2 id="questions-title" className="text-heading text-center text-ink">
        Questions
      </h2>
      <Accordion.Root type="single" collapsible className="mt-8 border-b border-hairline">
        {QUESTIONS.map((item) => (
          <Accordion.Item key={item.q} value={item.q} className="border-t border-hairline">
            <Accordion.Header>
              <Accordion.Trigger className="group flex min-h-14 w-full items-center justify-between gap-4 py-4 text-left text-base font-medium text-ink">
                {item.q}
                <ChevronDown
                  className="size-5 shrink-0 text-muted-ink transition-transform duration-200 group-data-[state=open]:rotate-180"
                  aria-hidden
                />
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content className="overflow-hidden text-base text-muted-ink data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
              <p className="pb-5">{item.a}</p>
            </Accordion.Content>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </section>
  )
}
