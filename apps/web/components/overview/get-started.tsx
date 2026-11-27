'use client'

import type { VenueId } from '@soba/core'
import { ArrowRight, ChevronDown, Star } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import Link from 'next/link'
import { Accordion } from 'radix-ui'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { BrandQR } from '@/components/kit/qr'
import { TelegramLinker } from '@/components/overview/qr-card'
import { buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { type SetupStep, type SetupStepId, useSetupSteps } from '@/features/home/setup-steps'
import { SITE_ORIGIN } from '@/lib/config'
import { useAddWatch } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'

const EASE = [0.22, 1, 0.36, 1] as const

/** Practice apps that need nothing but a free account: no real money anywhere. */
const PRACTICE_APPS: { venue: VenueId; name: string; line: string }[] = [
  { venue: 'hyperliquid', name: 'Hyperliquid', line: 'Testnet perps, signed by your wallet' },
  { venue: 'bybit', name: 'Bybit', line: 'Demo trading, with an API key' },
]

/** Coins a first watchlist usually starts with. */
const STARTER_COINS = ['BTC', 'ETH', 'SOL', 'HYPE']

/** ssych ui's check: the circle fills and the tick draws itself in when a step is done. */
function StepMark({ done, n }: { done: boolean; n: number }) {
  const reduced = useReducedMotion()
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors',
        done ? 'bg-up-soft text-up' : 'bg-control text-muted-ink',
      )}
    >
      {done ? (
        <svg viewBox="0 0 10 10" className="size-3.5" fill="none" aria-hidden>
          <motion.path
            d="M1.5 5.2 4 7.6 8.5 2.4"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.35, ease: EASE }}
          />
        </svg>
      ) : (
        n
      )}
    </span>
  )
}

function GlassesStep() {
  // A phone is what you'd scan with, so it gets the button; a computer gets the QR.
  const phone = useMediaQuery('(max-width: 640px)')
  if (phone) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-ink">Open Sōba on your G2, then type the code it shows.</p>
        <Link href={ROUTES.link} className={buttonClasses('primary', 'md', 'w-full')}>
          Type the code
        </Link>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-5">
      <div className="w-28 shrink-0 rounded-lg bg-raised p-2.5">
        <BrandQR
          value={`${SITE_ORIGIN}${ROUTES.link}`}
          label="QR code that opens Sōba’s link page"
          className="w-full"
        />
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-sm text-muted-ink">Open Sōba on your G2, then scan this with your phone.</p>
        <Link href={ROUTES.link} className={buttonClasses('secondary', 'sm', 'self-start')}>
          Or type the code here
        </Link>
      </div>
    </div>
  )
}

function AppStep() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-ink">Start on a test network: real markets, no real money.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {PRACTICE_APPS.map((app) => (
          <Link
            key={app.venue}
            href={`${ROUTES.app}?connect=${app.venue}&mode=test`}
            className="group flex items-center gap-3 rounded-lg bg-raised p-3 transition-colors hover:bg-control"
          >
            <VenueLogo venue={app.venue} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{app.name}</span>
              <span className="block truncate text-xs text-muted-ink">{app.line}</span>
            </span>
            <ArrowRight
              className="size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              aria-hidden
            />
          </Link>
        ))}
      </div>
      <Link href={ROUTES.connect} className="self-start text-xs font-medium text-accent-ink hover:underline">
        All apps
      </Link>
    </div>
  )
}

/** One tap watches a coin: the usual first picks, each a chip with its icon. */
export function StarterCoins() {
  const add = useAddWatch()
  return (
    <div className="flex flex-wrap gap-2">
      {STARTER_COINS.map((symbol) => (
        <button
          key={symbol}
          type="button"
          disabled={add.isPending}
          onClick={() =>
            add.mutate(
              { kind: 'coin', symbol },
              {
                onSuccess: () =>
                  toast.success(`Watching ${symbol}`, { description: 'On your glasses and in Alerts' }),
                onError: () => toast.error('Couldn’t add that. Try again.'),
              },
            )
          }
          className="flex items-center gap-2 rounded-full bg-raised py-1.5 pr-3 pl-1.5 text-sm font-medium text-ink transition-colors hover:bg-control disabled:opacity-50"
        >
          <AssetIcon symbol={symbol} size="sm" />
          {symbol}
          <Star className="size-3.5 text-faint" aria-hidden />
        </button>
      ))}
    </div>
  )
}

function WatchStep() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-ink">Your glasses tell you when a coin you watch moves.</p>
      <StarterCoins />
      <Link href={ROUTES.markets} className="self-start text-xs font-medium text-accent-ink hover:underline">
        Every coin in Markets
      </Link>
    </div>
  )
}

const BODIES: Record<SetupStepId, () => React.ReactNode> = {
  glasses: GlassesStep,
  app: AppStep,
  money: () => (
    <p className="text-sm text-muted-ink">
      An app has no money where it trades. Its page shows where the money is, and Add money.
    </p>
  ),
  watch: WatchStep,
  telegram: () => <TelegramLinker layout="row" />,
}

/**
 * A new account's setup (ssych ui's onboarding checklist, opened step by step
 * like Doppler's): glasses first, then an app, a coin and Telegram. The next
 * step is open with its own action inside, so nothing needs another page; a
 * finished step ticks itself off and the next one opens.
 */
export function GetStarted({ className, ...rest }: { className?: string; 'data-tour'?: string }) {
  const { steps, loading } = useSetupSteps()
  const reduced = useReducedMotion()
  const next = steps.find((s) => !s.done)
  const [open, setOpen] = useState('')
  const nextId = next?.id
  useEffect(() => {
    if (nextId) setOpen(nextId)
  }, [nextId])
  const done = steps.filter((s) => s.done).length

  return (
    <Card className={cn('flex flex-col', className)} aria-labelledby="setup-title" {...rest}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="setup-title" className="text-lg font-semibold tracking-[-0.01em] text-ink">
          Set up your glasses
        </h2>
        <span className="num text-xs text-muted-ink">
          {done} of {steps.length || 4}
        </span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-control" aria-hidden>
        <motion.div
          className="h-full origin-left rounded-full bg-up"
          initial={false}
          animate={{ scaleX: steps.length ? done / steps.length : 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.6, ease: EASE }}
        />
      </div>

      {loading ? (
        <div className="mt-4 flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : (
        <Accordion.Root
          type="single"
          collapsible
          value={open}
          onValueChange={setOpen}
          className="mt-3 flex flex-col"
        >
          {steps.map((step: SetupStep, i) => {
            const Body = BODIES[step.id]
            return (
              <Accordion.Item
                key={step.id}
                value={step.id}
                className="border-b border-hairline last:border-0"
              >
                <Accordion.Header className="m-0">
                  <Accordion.Trigger className="group flex w-full items-center gap-3 py-3 text-left">
                    <StepMark done={step.done} n={i + 1} />
                    <span
                      className={cn(
                        'flex-1 text-md font-medium',
                        step.done ? 'text-muted-ink line-through decoration-hairline' : 'text-ink',
                      )}
                    >
                      {step.done && <span className="sr-only">Done: </span>}
                      {step.label}
                    </span>
                    <ChevronDown
                      className="size-4 text-faint transition-transform group-data-[state=open]:rotate-180"
                      aria-hidden
                    />
                  </Accordion.Trigger>
                </Accordion.Header>
                <Accordion.Content className="pb-4 pl-10">
                  {step.done ? <p className="text-sm text-muted-ink">Done.</p> : <Body />}
                </Accordion.Content>
              </Accordion.Item>
            )
          })}
        </Accordion.Root>
      )}
    </Card>
  )
}
