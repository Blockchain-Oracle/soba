'use client'

import { ChartCandlestick, Plus } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useEffect, useRef } from 'react'
import { GlassesHome } from '@/components/glasses/glasses-home'
import { useGlasses } from '@/components/glasses/glasses-provider'
import { PageLayout, SectionHeader } from '@/components/kit/page-layout'
import { WatchlistCard } from '@/components/overview/watchlist-card'
import { useShell } from '@/components/shell/shell-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { authClient, isGuest } from '@/lib/auth-client'
import { useMe, usePortfolio } from '@/lib/queries'
import { DEFAULT_TRADE_COIN, tradeRoute } from '@/lib/routes'
import { FirstRun } from './first-run'
import { JustHappened } from './just-happened'
import { NeedsYou } from './needs-you'
import { Total } from './total'
import { TryThis } from './try-this'
import { YourApps } from './your-apps'

/** One large, plain action tile. */
const TILE =
  'flex flex-col items-center justify-center gap-2 rounded-lg bg-surface px-6 py-5 text-md font-medium text-ink shadow-sm transition-colors hover:bg-raised max-sm:py-4'

/** One of Home's two big starts: a place (link) or a dialog (button). */
function Tile({
  href,
  onClick,
  icon,
  label,
}: {
  href?: string
  onClick?: () => void
  icon: ReactNode
  label: string
}) {
  const inner = (
    <>
      <span className="text-muted-ink [&>svg]:size-5">{icon}</span>
      {label}
    </>
  )
  return href ? (
    <Link href={href} className={TILE}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={TILE}>
      {inner}
    </button>
  )
}

/**
 * Home is the glasses. They open first, real lens and all, and you use them
 * right here: the temple pads, Talk (this browser's mic), or typing to them.
 * Beside them, what just happened (wherever it came from) and what needs you;
 * on a demo account, the three things to try. Your total and apps follow.
 */
export function Home() {
  const portfolio = usePortfolio('me')
  const openConnect = useConnectDialog()
  const glasses = useGlasses()
  const { talkAt, takePendingQuestion } = useShell()
  const me = useMe()
  const connections = portfolio.data?.connections ?? []
  const hasApps = connections.length > 0
  const user = authClient.useSession().data?.user
  // Trying Sōba: the demo apps are set up already; linking a G2 and Telegram come with signing up.
  const trying = isGuest(user)
  const demo = me.data?.viewMode === 'test'

  // "Talk to your glasses" from anywhere (the sidebar, ⌘J, a page's chip): a question is said
  // to the glasses at once; without one, typing to the glasses gets the keyboard.
  const handled = useRef(0)
  useEffect(() => {
    if (!talkAt || talkAt === handled.current || !glasses) return
    handled.current = talkAt
    const question = takePendingQuestion()
    if (question) glasses.say(question)
    else document.querySelector<HTMLInputElement>('input[aria-label="Type to your glasses"]')?.focus()
  }, [talkAt, glasses, takePendingQuestion])

  return (
    <PageLayout
      rail={
        <>
          <JustHappened />
          <NeedsYou connections={connections} />
          {demo ? <TryThis /> : null}
          <WatchlistCard />
        </>
      }
    >
      {glasses ? <GlassesHome glasses={glasses} member={!trying} /> : null}
      <Total />
      {/* With nothing connected the total itself offers Connect: no second set of buttons. */}
      {hasApps && (
        <div className="grid grid-cols-2 gap-3">
          <Tile href={tradeRoute(DEFAULT_TRADE_COIN)} icon={<ChartCandlestick />} label="New trade" />
          <Tile onClick={() => openConnect()} icon={<Plus />} label="Connect an app" />
        </div>
      )}
      {!trying && !hasApps && !portfolio.isPending ? <FirstRun /> : null}
      {(hasApps || portfolio.isPending) && (
        <section aria-labelledby="your-apps" className="flex flex-col gap-3">
          <SectionHeader title={<span id="your-apps">Your apps</span>} />
          {portfolio.isPending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-17 rounded-lg" />
              ))}
            </div>
          ) : (
            <YourApps connections={connections} />
          )}
        </section>
      )}
      {!trying && hasApps ? <FirstRun /> : null}
    </PageLayout>
  )
}
