import { AppsGrid } from '@/components/landing/apps-grid'
import { DemoFeedProvider } from '@/components/landing/demo-feed'
import { FilmStory } from '@/components/landing/film/film-story'
import { Hardware } from '@/components/landing/film/hardware'
import { Hero } from '@/components/landing/film/hero'
import { TryLens } from '@/components/landing/film/try-lens'
import { GetIt } from '@/components/landing/get-it'
import { Questions } from '@/components/landing/questions'
import { SiteHeader } from '@/components/landing/site-header'
import { SiteFooter } from '@/components/site-footer'
import { loadDemo } from '@/lib/demo-data'
import { evenHubListed } from '@/lib/even-hub'

/** The demo's numbers are re-read at most this often for the first paint; the socket keeps them live after. */
export const revalidate = 30

/**
 * The landing page: Sōba's own Home zooming into the
 * lens, the eight apps flying in → the day as film, through the lens → the
 * lens to use (Try) → the apps → the glasses → questions → the invitation.
 * Every number on it comes from the live public demo.
 */
export default async function Home() {
  const [initial, listed] = await Promise.all([loadDemo(), evenHubListed()])
  return (
    <DemoFeedProvider initial={initial}>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero />
        <FilmStory />
        <TryLens />
        <AppsGrid />
        <Hardware />
        <GetIt listed={listed} />
        <Questions />
      </main>
      <SiteFooter />
    </DemoFeedProvider>
  )
}
