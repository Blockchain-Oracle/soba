import type { EarnProduct, Mode } from '@soba/core'
import { formatUsd } from '../../cards/numbers'
import type { ActionResult } from '../types'
import { agentExchange, info, midPrice } from './clients'
import { plain } from './open'

/**
 * Earning on Hyperliquid (plan R4-6): HYPE staking and the HLP vault.
 * Staking moves (to staking, delegate, undelegate, back to spot) can only be
 * signed by the account owner, so the website asks their wallet; HLP deposits
 * and withdrawals are signed by Sōba's approved agent, so they work from the
 * glasses too. HLP exists on Mainnet only.
 */

/** Hyperliquid's own vault (HLP), Mainnet. */
export const HLP_VAULT = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303' as const
/** Hyperliquid counts HYPE in staking in units of 1e-8 and vault dollars in 1e-6. */
export const HYPE_WEI = 1e8
const USD_UNITS = 1e6
const VALIDATORS_TTL_MS = 10 * 60_000

export interface StakingValidator {
  address: `0x${string}`
  name: string
  /** Predicted yearly rate over the last week, as a fraction, after commission. */
  apr: number
  commission: number
  /** HYPE staked to it. */
  stake: number
}

const validatorCache: Partial<Record<Mode, { at: number; list: Promise<StakingValidator[]> }>> = {}

/** Active validators that take delegations, the most staked first (Hyperliquid's own order of trust). */
export function stakingValidators(mode: Mode): Promise<StakingValidator[]> {
  const hit = validatorCache[mode]
  if (hit && Date.now() - hit.at < VALIDATORS_TTL_MS) return hit.list
  const list = info[mode].validatorSummaries().then((all) =>
    all
      .filter((v) => v.isActive && !v.isJailed)
      .map((v) => {
        const week = v.stats.find(([period]) => period === 'week')?.[1]
        return {
          address: v.validator as `0x${string}`,
          name: v.name,
          apr: Number(week?.predictedApr ?? 0),
          commission: Number(v.commission),
          stake: Number(v.stake) / HYPE_WEI,
        }
      })
      .sort((a, b) => b.stake - a.stake),
  )
  list.catch(() => {
    delete validatorCache[mode]
  })
  validatorCache[mode] = { at: Date.now(), list }
  return list
}

/** What staking pays across the network: each validator's rate weighted by its stake. */
function networkApr(validators: StakingValidator[]): number | null {
  const total = validators.reduce((sum, v) => sum + v.stake, 0)
  if (!total) return null
  return validators.reduce((sum, v) => sum + v.apr * v.stake, 0) / total
}

export async function hyperliquidEarn(input: {
  connectionId: string
  mode: Mode
  user: `0x${string}`
  /** HYPE free on spot (from the account's holdings). */
  spotHype: number
  /** USDC free to move from perps (the vault takes it from there). */
  withdrawableUsd: number | null
  /** Sōba's agent is approved on this account. */
  agent: boolean
}): Promise<EarnProduct[]> {
  const { mode, user } = input
  const base = { connectionId: input.connectionId, venue: 'hyperliquid' as const, mode }
  const [summary, delegations, validators, hype] = await Promise.all([
    info[mode].delegatorSummary({ user }),
    info[mode].delegations({ user }),
    stakingValidators(mode).catch(() => []),
    midPrice(mode, 'HYPE'),
  ])
  const delegated = Number(summary.delegated)
  const pending = Number(summary.totalPendingWithdrawal)
  const lockedUntil = Math.max(0, ...delegations.map((d) => d.lockedUntilTimestamp))
  const staking: EarnProduct = {
    ...base,
    id: `${input.connectionId}:hype-stake`,
    key: 'hype-stake',
    kind: 'stake',
    name: 'HYPE staking',
    asset: 'HYPE',
    apy: networkApr(validators),
    terms: 'Locked 1 day after you stake. Back to spot in 7 days',
    available: input.spotHype,
    position:
      delegated > 0 || pending > 0
        ? {
            amount: delegated,
            valueUsd: delegated * (hype ?? 0),
            ...(pending > 0 ? { pending: { amount: pending, until: null } } : {}),
            lockedUntil: lockedUntil > Date.now() ? lockedUntil : null,
          }
        : null,
    signer: 'browser',
    can: [
      ...(input.spotHype > 0 ? (['deposit'] as const) : []),
      ...(delegated > 0 ? (['withdraw'] as const) : []),
    ],
  }
  if (mode !== 'live') return [staking]

  const [vault, equities] = await Promise.all([
    info.live.vaultDetails({ vaultAddress: HLP_VAULT }),
    info.live.userVaultEquities({ user }),
  ])
  const mine = equities.find((e) => e.vaultAddress.toLowerCase() === HLP_VAULT)
  const equity = mine ? Number(mine.equity) : 0
  const hlp: EarnProduct = {
    ...base,
    id: `${input.connectionId}:hlp`,
    key: 'hlp',
    kind: 'vault',
    name: 'HLP vault',
    asset: 'USDC',
    apy: vault ? Number(vault.apr) : null,
    terms: 'Locked 4 days after each deposit. Returns move with HLP’s trading',
    available: input.withdrawableUsd,
    position:
      equity > 0.005
        ? {
            amount: equity,
            valueUsd: equity,
            lockedUntil: mine && mine.lockedUntilTimestamp > Date.now() ? mine.lockedUntilTimestamp : null,
          }
        : null,
    signer: 'key',
    can: input.agent
      ? [
          ...((input.withdrawableUsd ?? 0) >= 1 ? (['deposit'] as const) : []),
          ...(equity > 0.005 ? (['withdraw'] as const) : []),
        ]
      : [],
    ...(input.agent ? {} : { off: 'Approve Sōba in Apps to use HLP from here' }),
  }
  return [staking, hlp]
}

/** Into or out of HLP, signed by Sōba's agent. `usd`: dollars (whole cents are sent). */
export async function hlpTransfer(input: {
  agentKey: `0x${string}`
  isDeposit: boolean
  usd: number
}): Promise<ActionResult> {
  const units = Math.floor(input.usd * USD_UNITS)
  if (units < 1) return { ok: false, headline: 'Nothing to move', detail: 'The amount is too small' }
  try {
    await agentExchange('live', input.agentKey).vaultTransfer({
      vaultAddress: HLP_VAULT,
      isDeposit: input.isDeposit,
      usd: units,
    })
    return {
      ok: true,
      headline: input.isDeposit
        ? `Put ${formatUsd(input.usd)} in HLP`
        : `Took ${formatUsd(input.usd)} out of HLP`,
      detail: input.isDeposit ? 'Locked for 4 days' : 'Back in your perps balance',
    }
  } catch (error) {
    return {
      ok: false,
      headline: input.isDeposit ? 'HLP didn’t take the deposit' : 'HLP didn’t pay out',
      detail: plain(error instanceof Error ? error.message : String(error)),
    }
  }
}
