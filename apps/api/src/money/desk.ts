import { type Card, MONEY, MONEY_WORDS } from '@soba/core'
import { resultCard, resultStatus } from '../cards/deck'
import { updateActivity } from '../connections/repo'
import { hub } from '../gateway/hub'
import { telegramNotice } from '../telegram/notify'
import type { MoneyBook, MoneyJob, MoneyOutcome, MoneySpec } from './book'
import { holdKey } from './book'
import { deliveryFor } from './deliver'
import { runMoney } from './pipeline'
import { watchUnknown } from './reconcile'

/** What one user's engine lends the money desk. */
export interface DeskHost {
  userId: string
  /** An Activity row, with its account named as it is now. */
  log: MoneyBook['log']
  /** Lenses worn and looking now. */
  lenses: () => { pushInterrupt: (card: Card) => void }[]
  /** Keep the engine (and its venue streams) running while an Unknown is checked. */
  keepRunning: () => () => void
  /** A send settled: read the account again and redraw the lens. */
  refreshed: (connectionId: string) => void
}

/**
 * One user's money desk: every send goes through `runMoney`, and an Unknown
 * holds new money actions on its coin until the account says what happened.
 * Late results reach the user where they are (`deliver.ts`).
 */
export class MoneyDesk {
  private readonly unsettled = new Map<string, { record?: string; release: () => void }>()

  constructor(private readonly host: DeskHost) {}

  readonly book: MoneyBook = {
    log: (row) => this.host.log(row),
    update: (record, change) => updateActivity(record, this.host.userId, change),
    changed: () => hub.publishActivity(this.host.userId),
    hold: (key, record) => {
      if (!this.unsettled.has(key)) this.unsettled.set(key, { record, release: this.host.keepRunning() })
    },
    release: (key) => {
      this.unsettled.get(key)?.release()
      this.unsettled.delete(key)
    },
    settled: (outcome, job) => this.deliver(outcome, job),
  }

  run(spec: MoneySpec): Promise<MoneyOutcome> {
    return runMoney(spec, this.book)
  }

  /** "Checking your last BTC order": an Unknown on this coin holds new money actions on it. */
  busy(connectionId: string, coin: string | undefined): readonly string[] | null {
    if (!coin || !this.unsettled.has(holdKey(connectionId, coin))) return null
    return MONEY_WORDS.busy(coin)
  }

  /** A send cut off by a restart: check the account for it now, with a fresh window. */
  recheck(job: MoneyJob, record: string, sentAt: number): Promise<MoneyOutcome> {
    return watchUnknown({ job, record, sentAt, book: this.book, until: Date.now() + MONEY.giveUpMs })
  }

  /** An Unknown ended (or Sōba stopped checking): the lens if worn, else Telegram; the bell always. */
  private deliver(outcome: MoneyOutcome, job: MoneyJob): void {
    const { result, state, record } = outcome
    const lines = [result.headline, result.detail ?? ''].filter(Boolean)
    const lenses = this.host.lenses()
    const where = deliveryFor({ worn: lenses.length > 0 })
    if (where.lens) {
      const card = resultCard({
        target: job.instrument ?? job.app,
        mode: job.conn.mode,
        status: resultStatus(result),
        lines,
        ...(record ? { record } : { unsaved: true }),
      })
      for (const lens of lenses) lens.pushInterrupt(card)
    }
    hub.publishAlert(this.host.userId, {
      title: 'Result',
      lines,
      // The toast splits "what · money" at its last dot: the headline, then the detail's first part.
      summary: [result.headline, result.detail?.split(' · ')[0]].filter(Boolean).join(' · '),
      replaces: `money:${job.clientRef}`,
      about: {
        mode: job.conn.mode,
        venue: job.conn.venue,
        symbol: job.instrument && /^[A-Z0-9]{1,12}$/.test(job.instrument) ? job.instrument : undefined,
        tone: result.ok ? 'up' : state === 'unknown' ? 'warn' : 'down',
      },
      at: Date.now(),
    })
    if (where.telegram)
      void telegramNotice(this.host.userId, 'receipt', {
        title: result.ok ? job.app : `${job.app}: ${state === 'unknown' ? 'not confirmed' : 'not done'}`,
        text: [lines.join(' · ')],
      })
    this.host.refreshed(job.conn.id)
  }
}
