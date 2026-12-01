import type { Metadata } from 'next'
import { Deck } from '@/components/deck/deck'
import './deck.css'

export const metadata: Metadata = {
  title: 'Pitch deck',
  description:
    'Sōba in one minute: eight trading apps and Telegram on Even G2 glasses, what needs you first, and a tap or a sentence to act on it.',
}

/** The one-minute pitch, slide by slide. */
export default function DeckPage() {
  return <Deck />
}
