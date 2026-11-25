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
    a: 'Only the trades you confirm, and never out of your account. Exchange keys must be trade-only (view-only for Coinbase): Sōba asks the exchange and refuses keys that can withdraw. Hyperliquid and Polymarket use trade-only keys you approve in your wallet, and you can revoke them any time.',
  },
  {
    q: 'Which apps work today?',
    a: 'Hyperliquid, Polymarket, Binance, Bybit, OKX and Coinbase (read-only), plus Gram Wallet and Trust Wallet for balances and sends you approve in the wallet.',
  },
  {
    q: 'What is Practice?',
    a: 'Each app’s own practice account, with practice money. Polymarket’s is your real account, read-only. One switch moves the website and your glasses between Live and Practice.',
  },
  {
    q: 'Which glasses does it work with?',
    a: 'Even Realities G2. Install Sōba from the Even Hub, then link it once with the code it shows.',
  },
  {
    q: 'Is it free?',
    a: 'Yes. Sōba charges nothing; your apps’ own trading fees still apply.',
  },
]

/** Plain question stack (Kraken recipe): hairline rows, no card, the whole row is the control. */
export function Questions() {
  return (
    <section aria-labelledby="questions-title" className="mx-auto max-w-[828px] px-4 pt-24 sm:pt-28">
      <h2 id="questions-title" className="text-heading text-center text-headline">
        Questions
      </h2>
      <Accordion.Root type="single" collapsible className="mt-8 border-b border-edge">
        {QUESTIONS.map((item) => (
          <Accordion.Item key={item.q} value={item.q} className="border-t border-edge">
            <Accordion.Header>
              <Accordion.Trigger className="group flex min-h-14 w-full items-center justify-between gap-4 py-4 text-left text-base font-medium text-headline">
                {item.q}
                <ChevronDown
                  className="size-5 shrink-0 text-caption transition-transform duration-200 group-data-[state=open]:rotate-180"
                  aria-hidden
                />
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content className="overflow-hidden text-base text-caption data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
              <p className="pb-5">{item.a}</p>
            </Accordion.Content>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </section>
  )
}
