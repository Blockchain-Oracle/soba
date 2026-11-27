import { randomBytes } from 'node:crypto'
import { MONEY, MONEY_WORDS, type Mode, stateOf } from '@soba/core'
import type { ActionResult } from '../venues/types'
import { type MoneyBook, type MoneyOutcome, type MoneySpec, settleRow } from './book'
import { watchUnknown } from './reconcile'
import { noAnswer } from './transport'

/**
 * One way to send money, for every surface (`41-money-flow.md`): the lens's
 * tap, the website's Confirm, a spoken order, a copied call, a shortcut.
 *
 * 1. The Activity row is written first, as Sending, carrying Sōba's own id for
 *    the order (`clientRef`), so a send is on record before the app sees it.
 * 2. The app gets 10 seconds. An answer settles the same row.
 * 3. No answer is Unknown, never failed: the row says so, new actions on the
 *    same coin wait, and the account is checked until the evidence settles it
 *    (`reconcile.ts`). The late result then reaches the user where they are.
 */

/** Sōba's own id for one send: the app files the order under it, so it can be found after no answer. */
export function newClientRef(): string {
  return randomBytes(16).toString('hex')
}

/** Practice only, never in production: hold every answer this long, to watch Unknown settle in place. */
function stubMs(mode: Mode): number {
  if (process.env.NODE_ENV === 'production' || mode !== 'test') return 0
  const ms = Number(process.env.SOBA_MONEY_STUB_MS ?? 0)
  return Number.isFinite(ms) && ms > 0 ? ms : 0
}

const sleep = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))

/** The app's answer, never thrown: a thrown "no answer" is Unknown, anything else a refusal. */
function answerOf(spec: MoneySpec): Promise<ActionResult> {
  const started = Date.now()
  const hold = stubMs(spec.conn.mode)
  return spec
    .send()
    .catch(
      (error): ActionResult =>
        noAnswer(error)
          ? { ok: false, unknown: true, ...MONEY_WORDS.unknown(spec.app) }
          : {
              ok: false,
              headline: `${spec.app} said no`,
              detail: String((error as Error)?.message ?? error).slice(0, 90),
            },
    )
    .then(async (result) => {
      if (hold) await sleep(Math.max(0, hold - (Date.now() - started)))
      return result
    })
}

/** The flow's timings; tests pass shorter ones. */
export type MoneyTiming = Record<'answerMs' | 'checkEveryMs' | 'missingGraceMs' | 'giveUpMs', number>

export async function runMoney(
  spec: MoneySpec,
  book: MoneyBook,
  timing: MoneyTiming = MONEY,
): Promise<MoneyOutcome> {
  const sentAt = Date.now()
  const record = await book
    .log({
      connectionId: spec.conn.id,
      venue: spec.conn.venue,
      mode: spec.conn.mode,
      kind: spec.kind,
      status: 'sending',
      summary: `Sending: ${spec.label}`,
      detail: {
        ...spec.detail,
        clientRef: spec.clientRef,
        label: spec.label,
        instrument: spec.instrument ?? null,
        state: 'sending',
        sentAt,
      },
    })
    .catch(() => undefined)
  book.changed()

  const answer = answerOf(spec)
  const first = await Promise.race([answer, sleep(timing.answerMs)])
  if (first && !first.unknown) {
    const kept = await spec.after?.(first).catch(() => undefined)
    return settleRow(book, spec, record, first, stateOf(first, { wallet: spec.wallet }), kept)
  }

  const words = MONEY_WORDS.unknown(spec.app)
  if (record)
    await book
      .update(record, {
        status: 'unknown',
        summary: `${words.headline}: ${spec.label}`,
        detail: { state: 'unknown', headline: words.headline, said: words.detail },
      })
      .catch(() => false)
  book.changed()
  void watchUnknown({
    job: spec,
    record,
    sentAt,
    late: answer,
    book,
    wallet: spec.wallet,
    after: spec.after,
    timing,
  })
  return { result: { ok: false, unknown: true, ...words }, state: 'unknown', record }
}
