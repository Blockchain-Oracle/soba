import type { VenueId } from '@soba/core'

/**
 * "A day of glances" (plan §R5.7): the one table the landing's story, the
 * scene generator (scripts/scenes) and later the marketing film all read.
 * The glasses stay put; the world behind them moves through a day, and each
 * step is one glance at a real Sōba screen.
 */

/** The places behind the glasses. Each is one generated plate (public/scenes/<id>-*.avif). */
export const PLATES = {
  dawn: {
    place: 'an empty, quiet bedroom at dawn, a bedside table by the window, the bed unmade, nobody there',
    alt: 'A bedroom at dawn, soft blue light through the window.',
  },
  train: {
    place: 'a seat on a commuter train, the window and the aisle ahead',
    alt: 'A commuter train in the morning, light through the windows.',
  },
  street: {
    place: 'a pedestrian crossing in a city street, morning rush, people walking away across the crossing',
    alt: 'A city crossing in the morning, people waiting at the lights.',
  },
  cafe: {
    place: 'a café table by the window, a cup of coffee and a laptop',
    alt: 'A café table mid-morning, coffee and an open laptop.',
  },
  meeting: {
    place: 'a meeting room table, colleagues and a screen out of focus',
    alt: 'A meeting room at lunchtime, people around a table.',
  },
  dusk: {
    place: 'a quiet street walking home at dusk, shop lights coming on',
    alt: 'A street at dusk, shop windows lit.',
  },
  dinner: {
    place: 'a dinner table at night, candles and plates, warm low light',
    alt: 'A dinner table at night by candlelight.',
  },
} as const

export type PlateId = keyof typeof PLATES

/** What the lens shows at a step: a real Lens 2.0 screen, fed with the live demo account. */
export type GlanceKind =
  | 'quiet' // the morning: every account in one line
  | 'home' // Home: holdings, riskiest first
  | 'alert' // a shortcut's frame: what happened, what it suggests, Skip first
  | 'result' // the read-back before anything is sent
  | 'detail' // one position, with its chart
  | 'voice' // a spoken command
  | 'bet' // a prediction-market bet
  | 'away' // the evening: Home again, nothing urgent

export interface DayStep {
  time: string
  plate: PlateId
  glance: GlanceKind
  /** The one line of copy for this step. */
  line: string
  /** Venue marks that arrive with this step's data. */
  logos: VenueId[]
  /** Daylight from 0 (night) to 1 (noon): the sky, the 3D key light and how bright the lens reads. */
  daylight: number
}

export const DAY: DayStep[] = [
  {
    time: '06:55',
    plate: 'dawn',
    glance: 'quiet',
    line: 'Your trading day, at a glance.',
    logos: [],
    daylight: 0.35,
  },
  {
    time: '07:40',
    plate: 'train',
    glance: 'home',
    line: 'Every app in one place. Riskiest first.',
    logos: ['hyperliquid', 'polymarket'],
    daylight: 0.7,
  },
  {
    time: '08:12',
    plate: 'street',
    glance: 'alert',
    line: 'Your shortcut sees it first.',
    logos: ['hyperliquid'],
    daylight: 0.85,
  },
  {
    time: '08:13',
    plate: 'street',
    glance: 'result',
    line: 'Read back. Nothing sends until you tap.',
    logos: ['hyperliquid'],
    daylight: 0.85,
  },
  {
    time: '10:30',
    plate: 'cafe',
    glance: 'detail',
    line: 'The chart, only when you open it.',
    logos: ['hyperliquid'],
    daylight: 1,
  },
  {
    time: '13:05',
    plate: 'meeting',
    glance: 'voice',
    line: 'Say it. It reads it back.',
    logos: ['polymarket'],
    daylight: 0.95,
  },
  {
    time: '18:40',
    plate: 'dusk',
    glance: 'bet',
    line: 'Your bets too.',
    logos: ['polymarket'],
    daylight: 0.3,
  },
  {
    time: '22:10',
    plate: 'dinner',
    glance: 'away',
    line: 'When nothing needs you, it stays quiet.',
    logos: [],
    daylight: 0.05,
  },
]

/** Scroll length of one step, in viewport heights. */
export const STEP_VH = 100
