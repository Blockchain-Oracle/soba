import {
  activityStatus,
  type Mode,
  type MoneyEvidence,
  type MoneyRowStatus,
  type MoneyState,
  type VenueId,
} from '@soba/core'
import type { ActionResult } from '../venues/types'

/** The shapes the money pipeline and its reconciler share, and the one way a send's row ends. */

/** What a send is, for the row and for checking it afterwards. */
export interface MoneyJob {
  conn: { id: string; venue: VenueId; mode: Mode }
  /** The app's name, as the receipt says it ("Bybit"). */
  app: string
  /** Activity's kind ("open", "close", "bet"…). */
  kind: string
  /** The review's one line ("Long BTC 5x"): the receipt's words when only the account can say what happened. */
  label: string
  /** The coin or market it acts on: an Unknown there holds new actions on it. */
  instrument?: string
  clientRef: string
  /** What the account shows now (the order by Sōba's id, fills, the position). */
  evidence?: (sentAt: number) => Promise<Omit<MoneyEvidence, 'answer' | 'graceOver'> | null>
}

export interface MoneySpec extends MoneyJob {
  detail: Record<string, unknown>
  send: () => Promise<ActionResult>
  /**
   * Runs on the app's answer (in time or late), before its row is written: the
   * caller's own follow-up (a fresh read for the Result's lines), and what the
   * row should keep from it.
   */
  after?: (result: ActionResult) => Promise<Record<string, unknown> | undefined>
  /** Wallet jobs end Approved, not Done. */
  wallet?: boolean
}

export interface MoneyOutcome {
  result: ActionResult
  state: MoneyState
  record?: string
  /** Its Activity row couldn't be saved: the result says "History not confirmed". */
  unsaved?: boolean
}

/** What the pipeline needs from the user's engine: their Activity, and who to tell. */
export interface MoneyBook {
  log: (row: {
    connectionId: string
    venue: VenueId
    mode: Mode
    kind: string
    status: MoneyRowStatus
    summary: string
    detail: Record<string, unknown>
  }) => Promise<string>
  update: (
    record: string,
    change: { status: MoneyRowStatus; summary: string; detail?: Record<string, unknown> },
  ) => Promise<boolean>
  /** Activity changed: refresh open tabs. */
  changed: () => void
  /** An Unknown holds new money actions on its coin, and keeps the engine running, until released. */
  hold: (key: string, record: string | undefined) => void
  release: (key: string) => void
  /** An Unknown ended (settled, or Sōba stopped checking): tell the user where they are. */
  settled: (outcome: MoneyOutcome, job: MoneyJob) => void
}

export const holdKey = (connectionId: string, instrument: string | undefined) =>
  `${connectionId}:${instrument ?? '*'}`

const line = (r: ActionResult) => [r.headline, r.detail].filter(Boolean).join(' · ')

/** Write an ending into the send's row (or a new one when the first write failed). */
export async function settleRow(
  book: MoneyBook,
  job: MoneyJob,
  record: string | undefined,
  result: ActionResult,
  state: MoneyState,
  extra: Record<string, unknown> = {},
): Promise<MoneyOutcome> {
  const ended = {
    status: activityStatus(state),
    summary: line(result),
    detail: {
      state,
      headline: result.headline,
      said: result.detail ?? null,
      venueRef: result.venueRef ?? null,
      ...extra,
    },
  }
  const saved = record
    ? await book
        .update(record, ended)
        .then((ok) => (ok ? record : undefined))
        .catch(() => undefined)
    : await book
        .log({
          connectionId: job.conn.id,
          venue: job.conn.venue,
          mode: job.conn.mode,
          kind: job.kind,
          ...ended,
          detail: { clientRef: job.clientRef, label: job.label, ...ended.detail },
        })
        .catch(() => undefined)
  book.changed()
  return { result, state, record: saved, ...(saved ? {} : { unsaved: true }) }
}
