import { Apps, Closing } from '@/components/landing/apps-and-close'
import { DeckStory } from '@/components/landing/deck-story'
import { Hero } from '@/components/landing/hero'
import { Safety } from '@/components/landing/safety'
import { SiteHeader } from '@/components/landing/site-header'
import { SiteFooter } from '@/components/site-footer'

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <DeckStory />
        <Safety />
        <Apps />
        <Closing />
      </main>
      <SiteFooter />
    </>
  )
}
