import { VENUES } from '@soba/core'
import type { Exchange } from 'ccxt'
import { noAnswer } from '../../money/transport'
import type { ActionResult } from '../types'
import type { CexVenue } from './exchange'

/**
 * Getting money to where an exchange account trades (`36-money-readiness.md`
 * §4): its own practice top-up (Demo Trading only) and the move from Funding
 * to trading (Real). Both stay inside the user's own account.
 */

/** One practice top-up, in USDT: Bybit allows up to 100,000 a request, OKX up to 5,000. */
export const PRACTICE_TOP_UP: Partial<Record<CexVenue, { usd: number; limit: string }>> = {
  bybit: { usd: 10_000, limit: 'Bybit allows one a minute' },
  okx: { usd: 5_000, limit: 'OKX allows 3 a day' },
}

type Raw = Record<string, (params: Record<string, unknown>) => Promise<unknown>>

/** Bybit's `demo-apply-money` or OKX's `demo-adjust-balance`, on the demo host (ccxt's demo mode). */
export async function topUpPractice(exchange: Exchange, venue: CexVenue): Promise<ActionResult> {
  const plan = PRACTICE_TOP_UP[venue]
  const name = VENUES[venue].name
  if (!plan) return { ok: false, headline: `${name} has no practice top-up` }
  const raw = exchange as unknown as Raw
  try {
    if (venue === 'bybit')
      await raw.privatePostV5AccountDemoApplyMoney!({
        adjustType: 0,
        utaDemoApplyMoney: [{ coin: 'USDT', amountStr: String(plan.usd) }],
      })
    else
      await raw.privatePostAccountDemoAdjustBalance!({
        type: 'increase',
        adjustments: [{ ccy: 'USDT', amt: String(plan.usd) }],
      })
    return {
      ok: true,
      headline: `Added ${plan.usd.toLocaleString('en-US')} practice USDT`,
      detail: `${name} Demo`,
    }
  } catch (error) {
    if (noAnswer(error)) return { ok: false, unknown: true, headline: `${name} didn't answer` }
    const text = String((error as Error)?.message ?? error)
    // The app's own limits, said as its limits (never "failed").
    if (/rate|too many|frequen|10006|once|limit/i.test(text))
      return { ok: false, headline: 'Not yet', detail: plan.limit }
    if (/equity|10,?000|enough/i.test(text))
      return {
        ok: false,
        headline: `${name} says there's enough practice money`,
        detail: 'It tops up below 10,000 USDT',
      }
    return { ok: false, headline: `${name} said no`, detail: text.slice(0, 80) }
  }
}

/** Funding → trading on the user's own Real account (Bybit's Unified Trading, OKX's trading account). */
export async function moveFromFunding(
  exchange: Exchange,
  venue: CexVenue,
  coin: string,
  amountUsd: number,
): Promise<ActionResult> {
  const name = VENUES[venue].name
  if (venue !== 'bybit' && venue !== 'okx')
    return { ok: false, headline: `${name} has no Funding wallet here` }
  try {
    await exchange.transfer(coin, amountUsd, 'funding', venue === 'bybit' ? 'unified' : 'trading')
    return {
      ok: true,
      headline: `Moved ${amountUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${coin} to trading`,
      detail: `From Funding · on your ${name} account`,
    }
  } catch (error) {
    if (noAnswer(error)) return { ok: false, unknown: true, headline: `${name} didn't answer` }
    const text = String((error as Error)?.message ?? error)
    if (/permission|not allowed|10005|50120/i.test(text))
      return {
        ok: false,
        headline: 'This key can’t move money between your wallets',
        detail: 'Add Transfer to the key',
      }
    if (/insufficient|not enough|balance/i.test(text))
      return { ok: false, headline: `Not enough ${coin} in Funding` }
    return { ok: false, headline: `${name} said no`, detail: text.slice(0, 80) }
  }
}
