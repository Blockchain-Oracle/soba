/**
 * Every money action, one flow (`41-money-flow.md` §1): a trade, a close, a
 * bet, a claim, a swap, a send, a move, earn, a copied call or a shortcut.
 * The lens, the website, voice and Telegram draw these states their own way;
 * the server walks them once. Pure: no clocks, no network.
 *
 * ```
 * draft ─► review ─► sending ─► placed ─► done | partial | resting | approved
 *   │        │          │          └────► failed
 *   │        │          └─► unknown (no answer in 10 s) ─► done | … | failed
 *   │        ├─► expired ─► review ("Check it again")
 *   │        └─► cancelled
 *   └─► refused
 * ```
 */

export type MoneyState =
  /** The inputs, before anything is checked. */
  | 'draft'
  /** Can't, with the reason and the one fix. */
  | 'refused'
  /** The read-back, waiting for Confirm (2 minutes). */
  | 'review'
  /** Confirmed: on its way to the app. */
  | 'sending'
  /** The app took it; its final state isn't read yet (a wallet waiting for its approval). */
  | 'placed'
  /** No answer in time. Sōba is checking the account; never shown as failed. */
  | 'unknown'
  /** It went through. */
  | 'done'
  /** Some of it went through. */
  | 'partial'
  /** It waits at the app (a limit, a stop entry, a TWAP). */
  | 'resting'
  /** A wallet signed it and it's on chain. */
  | 'approved'
  /** The app said no, in its own words. */
  | 'failed'
  /** The review ran out: prices moved. */
  | 'expired'
  /** Cancelled before it ran, or a resting order cancelled. */
  | 'cancelled'

/** Where a state can go; anything else leaves it where it is. */
export type MoneyEvent =
  | { type: 'ready' }
  | { type: 'refuse' }
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'expire' }
  | { type: 'recheck' }
  | { type: 'timeout' }
  | { type: 'answer'; answer: MoneyAnswer }
  | { type: 'evidence'; found: Verdict }
  | { type: 'fill'; partial?: boolean }

/** What an app answered (the venue adapters' `ActionResult`, reduced to what decides the state). */
export interface MoneyAnswer {
  ok: boolean
  /** No answer: a network error or a timeout. It may still have gone through. */
  unknown?: boolean
  /** Accepted, final state not read yet. */
  pending?: boolean
  resting?: boolean
  outcome?: 'partial' | 'rejected' | 'accepted'
}

/** Where an Unknown can end once the evidence says so. */
export type Verdict = 'done' | 'partial' | 'resting' | 'failed' | 'cancelled'

/** States that end the flow (a resting order still changes later, by a fill or a cancel). */
export const MONEY_FINAL: readonly MoneyState[] = [
  'refused',
  'done',
  'partial',
  'resting',
  'approved',
  'failed',
  'expired',
  'cancelled',
]

/** The flow's timings: the server waits 10 s for an answer, the lens 15 s for the server. */
export const MONEY = {
  answerMs: 10_000,
  lensAnswerMs: 15_000,
  /** How often an Unknown is checked against the account. */
  checkEveryMs: 4_000,
  /** An order the app has never heard of only counts as "not sent" after this long. */
  missingGraceMs: 30_000,
  /** After this, Sōba stops checking and says where to look. */
  giveUpMs: 120_000,
  /** A size within this share of what was sent counts as all of it. */
  wholeShare: 0.98,
} as const

/** The state an answer puts an action in. Wallet jobs end `approved`, not `done`. */
export function stateOf(answer: MoneyAnswer, opts: { wallet?: boolean } = {}): MoneyState {
  if (answer.unknown) return 'unknown'
  if (!answer.ok || answer.outcome === 'rejected') return 'failed'
  if (answer.pending || answer.outcome === 'accepted') return 'placed'
  if (answer.resting) return 'resting'
  if (answer.outcome === 'partial') return 'partial'
  return opts.wallet ? 'approved' : 'done'
}

/** One step of the flow. An event that doesn't apply leaves the state as it was. */
export function transition(state: MoneyState, event: MoneyEvent): MoneyState {
  switch (event.type) {
    case 'ready':
      return state === 'draft' ? 'review' : state
    case 'refuse':
      return state === 'draft' || state === 'review' ? 'refused' : state
    case 'confirm':
      return state === 'review' ? 'sending' : state
    case 'cancel':
      return state === 'review' || state === 'resting' ? 'cancelled' : state
    case 'expire':
      return state === 'review' ? 'expired' : state
    case 'recheck':
      return state === 'expired' || state === 'failed' ? 'review' : state
    case 'timeout':
      return state === 'sending' ? 'unknown' : state
    case 'answer': {
      if (state !== 'sending' && state !== 'unknown' && state !== 'placed') return state
      const next = stateOf(event.answer)
      // A late "no answer" never undoes an Unknown, and a lost answer never reads as failed.
      return next === 'unknown' && state !== 'sending' ? state : next
    }
    case 'evidence':
      return state === 'unknown' || state === 'sending' ? event.found : state
    case 'fill':
      return state === 'resting' || state === 'placed' ? (event.partial ? 'partial' : 'done') : state
  }
}

/**
 * What the account shows about one send, gathered after no answer: the app's
 * late answer, the order found by Sōba's own id, fills since the send, and the
 * position before and now (signed: long positive).
 */
export interface MoneyEvidence {
  answer?: MoneyAnswer
  order?: {
    status: 'filled' | 'partial' | 'open' | 'cancelled' | 'rejected' | 'missing'
    /** How much of it filled, in the instrument's units. */
    filled?: number
  }
  fills?: { size: number }
  position?: { before: number; now: number }
  /** What was sent, signed like the position (a sell is negative). */
  sent?: number
  /** The grace for "never arrived" is over (`MONEY.missingGraceMs`). */
  graceOver?: boolean
}

/**
 * What the evidence proves, strongest first: the app's own answer, the order
 * by Sōba's id, the fills, then a position change that can only be this send.
 * `null` while nothing is certain: the action stays Unknown and is checked again.
 */
export function verdict(e: MoneyEvidence): Verdict | null {
  if (e.answer && !e.answer.unknown) {
    const state = stateOf(e.answer)
    if (state === 'done' || state === 'partial' || state === 'resting' || state === 'failed') return state
  }
  const sent = Math.abs(e.sent ?? 0)
  const whole = (size: number) => sent === 0 || size >= sent * MONEY.wholeShare
  if (e.order) {
    const filled = e.order.filled ?? 0
    switch (e.order.status) {
      case 'filled':
        return 'done'
      case 'partial':
        return 'partial'
      case 'open':
        return filled > 0 ? 'partial' : 'resting'
      case 'cancelled':
      case 'rejected':
        // An unfilled market order the app cancelled changed nothing.
        return filled > 0 ? (whole(filled) ? 'done' : 'partial') : 'failed'
      case 'missing':
        break
    }
  }
  if (e.fills && e.fills.size > 0) return whole(e.fills.size) ? 'done' : 'partial'
  if (e.position && e.sent) {
    const moved = e.position.now - e.position.before
    const sameWay = Math.sign(moved) === Math.sign(e.sent)
    if (sameWay && Math.abs(moved) >= sent * MONEY.wholeShare) return 'done'
    const still = Math.abs(moved) < sent * (1 - MONEY.wholeShare)
    if (still && e.order?.status === 'missing' && e.graceOver) return 'failed'
    return null
  }
  if (e.order?.status === 'missing' && e.graceOver) return 'failed'
  return null
}

/** A money row's status in Activity: the words older readers already know, plus the flow's own. */
export type MoneyRowStatus = 'sending' | 'unknown' | 'done' | 'failed' | 'pending' | 'resting' | 'cancelled'

/** How Activity files a state: its coarse status, with the fine state kept in the row's detail. */
export function activityStatus(state: MoneyState): MoneyRowStatus {
  switch (state) {
    case 'done':
    case 'partial':
    case 'approved':
      return 'done'
    case 'placed':
      return 'pending'
    case 'refused':
    case 'expired':
      return 'failed'
    case 'draft':
    case 'review':
    case 'sending':
      return 'sending'
    default:
      return state
  }
}

/** The words for the states only Sōba knows (the app's own words cover the rest). */
export const MONEY_WORDS = {
  unknown: (app: string) => ({ headline: `${app} didn’t answer`, detail: 'Checking your account…' }),
  unconfirmed: (app: string) => ({ headline: `${app} didn’t confirm`, detail: `Check it in ${app}` }),
  neverArrived: (app: string) => ({ headline: 'Not sent', detail: `${app} never got it · Nothing changed` }),
  notFilled: (app: string) => ({ headline: `${app} didn’t fill it`, detail: 'Nothing changed' }),
  /** Settled from the account, not the app's answer: the review's own line, and who confirmed it. */
  confirmed: (app: string, label: string) => ({
    headline: label,
    detail: `Confirmed in your ${app} account`,
  }),
  partly: (app: string, label: string) => ({ headline: label, detail: `Part of it filled · see ${app}` }),
  waiting: (app: string, label: string) => ({ headline: label, detail: `Waiting at ${app}` }),
  busy: (symbol: string) => [`Checking your last ${symbol} order`, 'Wait a few seconds'] as const,
} as const
