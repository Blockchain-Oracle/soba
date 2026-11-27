'use client'

import { availability, networkOf, type Portfolio, type PredictionPosition } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccount, useSwitchChain, useWalletClient } from 'wagmi'
import { openWallet } from '@/components/providers/wallet-provider'
import { api, friendlyError, PlainError } from '@/lib/api'
import { polymarketOwnerClient } from '@/lib/polymarket-owner'
import { useConnections } from '@/lib/queries'
import { keys } from '@/lib/query-keys'
import { shortAddress } from '@/lib/venues'

export type ClaimState =
  | { kind: 'idle' }
  | { kind: 'working'; key: string; line: string }
  | { kind: 'done'; key: string; line: string }
  | { kind: 'error'; key: string; line: string }

/** One claim per won market (both outcomes of a market redeem together). */
function byMarket(positions: PredictionPosition[]): PredictionPosition[][] {
  const groups = new Map<string, PredictionPosition[]>()
  for (const p of positions) {
    if (!p.redeemable) continue
    const key = `${p.connectionId}:${p.conditionId}`
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.values()]
}

/**
 * Claiming won bets: the Polymarket account's owner wallet signs one redeem
 * per market (Polymarket's Relayer pays the gas); winning shares turn into
 * pUSD in the account. `key` names what is being claimed ("all" or a
 * condition id) so each button shows its own progress.
 */
export function useClaim() {
  const { data: walletClient } = useWalletClient()
  const { address, isConnected } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const connections = useConnections()
  const queryClient = useQueryClient()
  const [state, setState] = useState<ClaimState>({ kind: 'idle' })

  async function claim(positions: PredictionPosition[], key: string) {
    const assertViewedReal = () => {
      if (queryClient.getQueryData<{ viewMode: 'live' | 'test' }>(keys.me)?.viewMode === 'test')
        throw new PlainError('Polymarket has no Practice account')
    }
    const assertCurrent = async (position: PredictionPosition) => {
      assertViewedReal()
      const view = await api<{ viewMode: 'live' | 'test' }>('/api/me')
      if (view.viewMode !== 'live' || position.mode !== 'live')
        throw new PlainError('Polymarket has no Practice account')
      const portfolio = await api<Portfolio>('/api/portfolio')
      assertViewedReal()
      const app = portfolio.connections.find((c) => c.connectionId === position.connectionId)
      if (portfolio.mode !== 'live' || !app) throw new PlainError('That Real account is no longer selected')
      const decision = availability(app.venue, networkOf(app.mode), 'claim', app.login, 'web')
      if (!decision.allowed) throw new PlainError(decision.condition.copy)
    }
    const markets = byMarket(positions)
    if (!markets.length) return
    let claimed = 0
    let usd = 0
    try {
      await assertCurrent(markets[0]![0]!)
      if (!isConnected || !walletClient) {
        await openWallet('Connect')
        return
      }
      for (const [i, market] of markets.entries()) {
        const first = market[0]!
        const conn = connections.data?.find((c) => c.id === first.connectionId)
        if (!conn) throw new PlainError('That Polymarket login is gone. Reconnect it on its page.')
        await assertCurrent(first)
        const owner = conn.meta.owner
        if (owner && address && owner.toLowerCase() !== address.toLowerCase())
          throw new PlainError(
            `Switch your wallet to ${shortAddress(owner)}: only the wallet that owns this Polymarket account can claim.`,
          )
        setState({
          kind: 'working',
          key,
          line:
            markets.length > 1
              ? `Confirm claim ${i + 1} of ${markets.length} in your wallet…`
              : 'Confirm the claim in your wallet…',
        })
        const client = await polymarketOwnerClient(walletClient, switchChainAsync, conn.accountRef)
        await assertCurrent(first)
        const handle = await client.redeemPositions({ conditionId: first.conditionId })
        setState({ kind: 'working', key, line: 'Polymarket is paying it out…' })
        await handle.wait()
        claimed++
        usd += market.reduce((sum, p) => sum + p.shares, 0)
        await api(`/api/connections/${encodeURIComponent(conn.id)}/refresh`, { method: 'POST' }).catch(
          () => {},
        )
      }
      setState({
        kind: 'done',
        key,
        line: `Claimed $${usd.toFixed(2)}${claimed > 1 ? ` from ${claimed} markets` : ''}. It's in your Polymarket balance.`,
      })
    } catch (err) {
      setState({
        kind: 'error',
        key,
        line:
          (claimed ? `Claimed ${claimed} of ${markets.length}. ` : '') +
          friendlyError(err, 'Polymarket didn’t take the claim. Try again.'),
      })
    } finally {
      await queryClient.invalidateQueries({ queryKey: keys.portfolio('me') })
    }
  }

  return { state, claim, busy: state.kind === 'working' }
}

/** Won bets waiting to be claimed, and what they pay ($1 a share). */
export function claimable(predictions: PredictionPosition[]): {
  positions: PredictionPosition[]
  usd: number
} {
  const positions = predictions.filter((p) => p.redeemable && p.shares > 0)
  return { positions, usd: positions.reduce((sum, p) => sum + p.shares, 0) }
}
