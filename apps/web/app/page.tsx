import { AppsGrid } from '@/components/landing/apps-grid'
import { Closing } from '@/components/landing/closing'
import { DayStory } from '@/components/landing/day/day-story'
import { DemoFeedProvider } from '@/components/landing/demo-feed'
import { HowItWorks } from '@/components/landing/how-it-works'
import { Questions } from '@/components/landing/questions'
import { Safety } from '@/components/landing/safety'
import { SiteHeader } from '@/components/landing/site-header'
import { TickerStrip } from '@/components/landing/ticker-strip'
import { SiteFooter } from '@/components/site-footer'
import { loadDemo } from '@/lib/demo-data'

/** The demo's numbers are re-read at most this often for the first paint; the socket keeps them live after. */
export const revalidate = 30

/**
 * The landing page (plan §R5.7): a day of glances → how it works → apps →
 * safety → questions → closing invitation → directory. Every number on it
 * comes from the live public demo.
 */
export default async function Home() {
  const initial = await loadDemo()
  return (
    <DemoFeedProvider initial={initial}>
      <SiteHeader />
      <TickerStrip />
      <main id="main" tabIndex={-1} className="outline-none">
        <DayStory />
        <HowItWorks />
        <AppsGrid />
        <Safety />
        <Questions />
        <Closing />
      </main>
      <SiteFooter />
    </DemoFeedProvider>
  )
}
