import { MONEY, MONEY_WORDS, type MoneyEvidence, stateOf, type Verdict, verdict } from '@soba/core'
import { and, gt, inArray } from 'drizzle-orm'
import { db } from '../db/client'
import { activity } from '../db/schema'
import type { ActionResult } from '../venues/types'
import { holdKey, type MoneyBook, type MoneyJob, type MoneyOutcome, settleRow } from './book'

/**
 * Settling an Unknown (`41-money-flow.md`): the app answered nothing in time,
 * so Sōba checks the account until the evidence is certain. Strongest first:
 * the app's late answer, the order found by Sōba's id, fills since the send,
 * then a position change that can only be this send (`verdict` in core).
 * While it checks, new money actions on the same coin wait. If two minutes
 * prove nothing, the row says where to look instead of guessing.
 */

const sleep = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))

/** The receipt for an ending the account proved (the app's own words weren't heard). */
function resultFor(found: Verdict, job: MoneyJob, evidence: MoneyEvidence): ActionResult {
  switch (found) {
    case 'done':
      return { ok: true, ...MONEY_WORDS.confirmed(job.app, job.label) }
    case 'partial':
      return { ok: true, outcome: 'partial', ...MONEY_WORDS.partly(job.app, job.label) }
    case 'resting':
      return { ok: true, resting: true, ...MONEY_WORDS.waiting(job.app, job.label) }
    case 'cancelled':
    case 'failed':
      return {
        ok: false,
        ...(evidence.order && evidence.order.status !== 'missing'
          ? MONEY_WORDS.notFilled(job.app)
          : MONEY_WORDS.neverArrived(job.app)),
      }
  }
}

export async function watchUnknown(input: {
  job: MoneyJob
  record: string | undefined
  sentAt: number
  /** The send still in flight (absent after a restart: only the account can say). */
  late?: Promise<ActionResult>
  book: MoneyBook
  wallet?: boolean
  after?: (result: ActionResult) => Promise<Record<string, unknown> | undefined>
  /** When to stop checking; a restart gives an old row a fresh window. */
  until?: number
  timing?: Record<'checkEveryMs' | 'missingGraceMs' | 'giveUpMs', number>
}): Promise<MoneyOutcome> {
  const timing: Record<'checkEveryMs' | 'missingGraceMs' | 'giveUpMs', number> = input.timing ?? MONEY
  const { job, record, sentAt, book } = input
  const key = holdKey(job.conn.id, job.instrument)
  book.hold(key, record)
  let late: ActionResult | null = null
  void input.late?.then((answer) => {
    late = answer
  })
  // After a restart there is no answer to wait for; with nothing to read either, say where to look.
  const until = !input.late && !job.evidence ? 0 : (input.until ?? sentAt + timing.giveUpMs)
  const answered = () => {
    const a = late as ActionResult | null
    return a && !a.unknown ? a : null
  }
  const finish = (outcome: MoneyOutcome) => {
    book.release(key)
    book.settled(outcome, job)
    return outcome
  }
  try {
    do {
      // A late answer wakes the check at once: Unknown turns to Done in place.
      await Promise.race([sleep(timing.checkEveryMs), input.late ?? sleep(timing.checkEveryMs)])
      const answer = answered()
      if (answer) {
        const kept = await input.after?.(answer).catch(() => undefined)
        return finish(
          await settleRow(book, job, record, answer, stateOf(answer, { wallet: input.wallet }), kept),
        )
      }
      const seen = await job.evidence?.(sentAt).catch(() => null)
      if (seen) {
        const evidence: MoneyEvidence = { ...seen, graceOver: Date.now() - sentAt >= timing.missingGraceMs }
        const found = verdict(evidence)
        if (found)
          return finish(
            await settleRow(book, job, record, resultFor(found, job, evidence), found, {
              settledBy: 'account',
            }),
          )
      }
    } while (Date.now() < until)
  } catch (error) {
    console.warn(`[money] checking ${job.app} failed: ${String(error).slice(0, 120)}`)
  }
  const words = MONEY_WORDS.unconfirmed(job.app)
  if (record)
    await book
      .update(record, {
        status: 'unknown',
        summary: `${words.headline}: ${job.label}`,
        detail: { state: 'unknown', unconfirmed: true, headline: words.headline, said: words.detail },
      })
      .catch(() => false)
  book.changed()
  return finish({ result: { ok: false, unknown: true, ...words }, state: 'unknown', record })
}

/** Rows a restart may have cut off mid-send (a day back is plenty: Sōba's sends settle in minutes). */
export async function unsettledRows(sinceMs = 24 * 60 * 60_000) {
  const rows = await db
    .select()
    .from(activity)
    .where(
      and(
        inArray(activity.status, ['sending', 'unknown']),
        gt(activity.createdAt, new Date(Date.now() - sinceMs)),
      ),
    )
  return rows.flatMap((r) =>
    r.detail.clientRef && !r.detail.unconfirmed && r.connectionId && r.venue && r.mode
      ? [{ ...r, connectionId: r.connectionId, venue: r.venue, mode: r.mode }]
      : [],
  )
}
