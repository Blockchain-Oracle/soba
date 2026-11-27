import type { VenueId } from '@soba/core'

/**
 * The landing film (plan R7, Part B; Abu's picks on the pick board): one
 * table that the page, the fal.ai prompts (scripts/film) and the marketing
 * cut all read. A day through the wearer's eyes, Sōba live on the right lens.
 *
 * - `place` and `hands` make the still (first person, hands doing something real).
 * - `motion` animates it into a short clip (slow, steady, no cuts).
 * - `framing` is where the camera sits: `through` the right lens (its rim down
 *   the right edge) or `full`, past the rim, with the lens filling the view.
 * - `lens` is the Lens 3.0 screen on the glass, built from live demo data.
 * - `pill` names the feature; `credit` names the apps in it.
 */

type Framing = 'through' | 'full'
export type ChapterLens = 'home' | 'needs' | 'alert' | 'review' | 'chart' | 'ask' | 'watch' | 'swap' | 'away'

export interface Chapter {
  id: string
  time: string
  place: string
  hands: string
  motion: string
  /** 0 night … 1 noon: the light in the still, and how bright the lens reads over it. */
  daylight: number
  framing: Framing
  lens: ChapterLens
  pill: string
  /** One line of copy beside the film. */
  line: string
  /** The apps in the scene (Telegram is the helper, not an app). */
  credit: (VenueId | 'telegram')[] | 'all'
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'dawn',
    time: '06:55',
    place:
      'a bedroom at dawn, sitting up at the edge of an unmade bed, a bedside table by a window with sheer curtains',
    hands: 'one hand reaching to silence a phone lying face down on the bedside table',
    motion: 'the hand slowly reaches and rests on the phone, the curtains drift a little in the cool light',
    daylight: 0.35,
    framing: 'through',
    lens: 'home',
    pill: 'Home',
    line: 'Your trading day, before your feet touch the floor.',
    credit: 'all',
  },
  {
    id: 'train',
    time: '07:40',
    place: 'a seat on a commuter train in the morning, the window beside you with the city passing outside',
    hands: 'both hands holding a paper coffee cup resting on the knee',
    motion: 'the city slides past the window, the carriage sways gently, steam rises from the cup',
    daylight: 0.7,
    framing: 'through',
    lens: 'needs',
    pill: 'Needs you',
    line: 'Every app in one place. Riskiest first.',
    credit: ['hyperliquid', 'binance', 'bybit'],
  },
  {
    id: 'street',
    time: '08:12',
    place:
      'crossing a wide city street at a pedestrian crossing in the morning rush, people walking away ahead',
    hands: 'one hand loosely holding the strap of a shoulder bag',
    motion: 'walking forward steadily across the crossing, a gentle natural head bob, people moving ahead',
    daylight: 0.85,
    framing: 'full',
    lens: 'alert',
    pill: 'Alert',
    line: 'Your shortcut sees it first.',
    credit: ['hyperliquid'],
  },
  {
    id: 'street-tap',
    time: '08:13',
    place: 'the far curb of the same city crossing, stopped for a moment by a lamp post',
    hands: 'one hand raised to touch the side of the head at the temple',
    motion: 'standing still, the hand lifts to the temple and lowers again, traffic passes behind',
    daylight: 0.85,
    framing: 'full',
    lens: 'review',
    pill: 'Read-back',
    line: 'Read back. Nothing sends until you tap.',
    credit: ['hyperliquid', 'telegram'],
  },
  {
    id: 'cafe',
    time: '10:30',
    place: 'a cafe table by a large window, a closed laptop and a small plant, the street soft outside',
    hands: 'one hand lifting a ceramic coffee cup from its saucer',
    motion: 'the cup lifts slowly toward the camera, light shifts across the table',
    daylight: 1,
    framing: 'through',
    lens: 'chart',
    pill: 'Chart',
    line: 'The chart, only when you open it.',
    credit: ['binance'],
  },
  {
    id: 'meeting',
    time: '13:05',
    place: 'a bright meeting room, sitting at a long table, colleagues across the table out of focus',
    hands: 'one hand writing in a paper notebook with a pen',
    motion: 'the pen moves across the page, a colleague gestures softly in the background',
    daylight: 0.95,
    framing: 'full',
    lens: 'ask',
    pill: 'Ask',
    line: 'Say it. It reads it back.',
    credit: ['polymarket'],
  },
  {
    id: 'desk',
    time: '16:20',
    place: 'a home desk in the afternoon, a window to the side, books and a lamp',
    hands: 'one hand holding a phone low, its screen glowing softly and too far to read',
    motion: 'the phone tilts slightly in the hand, afternoon light warms the desk',
    daylight: 0.6,
    framing: 'through',
    lens: 'watch',
    pill: 'Watchlist',
    line: 'The prices you watch, stepping by.',
    credit: ['hyperliquid', 'polymarket'],
  },
  {
    id: 'dusk',
    time: '18:40',
    place: 'walking home along a quiet street at dusk, shop windows and street lamps coming on',
    hands: 'hands at the sides, one swinging lightly in the edge of the frame',
    motion: 'walking slowly forward down the street, lamps glow, a cyclist passes far ahead',
    daylight: 0.3,
    framing: 'full',
    lens: 'swap',
    pill: 'Wallets',
    line: 'Your wallets too.',
    credit: ['trust', 'gram'],
  },
  {
    id: 'dinner',
    time: '22:10',
    place: 'a dinner table at night, candles, plates and glasses, friends out of focus in warm light',
    hands: 'one hand resting beside a wine glass on the table',
    motion: 'candle flames flicker, a friend laughs softly out of focus, the hand rests still',
    daylight: 0.05,
    framing: 'through',
    lens: 'away',
    pill: 'While away',
    line: 'When nothing needs you, it stays quiet.',
    credit: 'all',
  },
]

/** Scroll length of one chapter, in viewport heights: one flick of the wheel moves the day on (each chapter snaps). */
export const CHAPTER_VH = 70
