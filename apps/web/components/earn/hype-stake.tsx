'use client'

import { ExchangeClient, HttpTransport, InfoClient } from '@nktkas/hyperliquid'
import type { EarnAction, EarnProduct } from '@soba/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CircleX, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useAccount, useWalletClient } from 'wagmi'
import { openWallet, WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { AmountField } from '@/components/trade/trade-ticket'
import { Button } from '@/components/ui/button'
import { ChoiceMenu } from '@/components/ui/choice-menu'
import { api, friendlyError } from '@/lib/api'
import { keys } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'
import { apy, floorTo } from './earn-format'

/** Hyperliquid counts staked HYPE in units of 1e-8. */
const WEI = 1e8
const decimal = (v: string) => /^\d*\.?\d*$/.test(v)

interface Validator {
  address: `0x${string}`
  name: string
  apr: number
  commission: number
  stake: number
}

type Step =
  | { kind: 'idle' }
  | { kind: 'working'; line: string }
  | { kind: 'done'; line: string }
  | { kind: 'error'; line: string }

/**
 * HYPE staking, signed by the account owner's wallet (Hyperliquid lets only
 * the owner move HYPE into or out of staking). Stake: move HYPE from spot to
 * staking, then delegate it to a validator (two signatures). Unstake:
 * undelegate (after the 1-day lock), then send it back to spot, which takes
 * 7 days.
 */
function HypeStakeInner({
  product,
  action,
  account,
}: {
  product: EarnProduct
  action: EarnAction
  account: string
}) {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const queryClient = useQueryClient()
  const testnet = product.mode === 'test'
  const validators = useQuery({
    queryKey: ['hl-validators', product.mode],
    queryFn: () =>
      api<{ validators: Validator[] }>(`/api/earn/validators?mode=${product.mode}`).then((r) => r.validators),
    staleTime: 10 * 60_000,
  })
  const [chosen, setChosen] = useState<string | null>(null)
  const validator = validators.data?.find((v) => v.address === chosen) ?? validators.data?.[0]
  const [amount, setAmount] = useState('')
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const max = action === 'deposit' ? (product.available ?? 0) : (product.position?.amount ?? 0)
  const value = Number(amount) || 0
  const owner = account.toLowerCase()
  const wrongWallet = Boolean(isConnected && address && address.toLowerCase() !== owner)
  const busy = step.kind === 'working'

  async function run() {
    if (!walletClient) {
      await openWallet('Connect')
      return
    }
    const wei = Math.floor(value * WEI)
    if (wei < 1) return
    const exchange = new ExchangeClient({
      transport: new HttpTransport({ isTestnet: testnet }),
      wallet: walletClient,
    })
    try {
      if (action === 'deposit') {
        if (!validator) throw new Error('No validator to stake with right now')
        setStep({ kind: 'working', line: 'Approve 1 of 2 in your wallet: move HYPE to staking…' })
        await exchange.cDeposit({ wei })
        setStep({ kind: 'working', line: `Approve 2 of 2: delegate to ${validator.name}…` })
        await exchange.tokenDelegate({ validator: validator.address, wei, isUndelegate: false })
        setStep({
          kind: 'done',
          line: `Staked ${value} HYPE with ${validator.name}. Locked for 1 day; earns from now.`,
        })
      } else {
        // Undelegate from the largest delegations first until the amount is covered.
        const info = new InfoClient({ transport: new HttpTransport({ isTestnet: testnet }) })
        const delegations = (await info.delegations({ user: account as `0x${string}` }))
          .map((d) => ({
            validator: d.validator as `0x${string}`,
            wei: Math.floor(Number(d.amount) * WEI),
            lockedUntil: d.lockedUntilTimestamp,
          }))
          .sort((a, b) => b.wei - a.wei)
        const open = delegations.filter((d) => d.lockedUntil <= Date.now())
        if (!open.length) {
          const until = Math.min(...delegations.map((d) => d.lockedUntil))
          throw new Error(
            `Still locked until ${new Date(until).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`,
          )
        }
        let left = wei
        const plan = open.flatMap((d) => {
          if (left <= 0) return []
          const take = Math.min(left, d.wei)
          left -= take
          return [{ validator: d.validator, wei: take }]
        })
        const total = plan.length + 1
        for (const [i, p] of plan.entries()) {
          setStep({ kind: 'working', line: `Approve ${i + 1} of ${total} in your wallet: undelegate…` })
          await exchange.tokenDelegate({ validator: p.validator, wei: p.wei, isUndelegate: true })
        }
        const moved = wei - left
        setStep({ kind: 'working', line: `Approve ${total} of ${total}: send it back to spot…` })
        await exchange.cWithdraw({ wei: moved })
        setStep({
          kind: 'done',
          line: `Unstaking ${moved / WEI} HYPE. It reaches your spot balance in 7 days.`,
        })
      }
      await queryClient.invalidateQueries({ queryKey: ['earn'] })
      await queryClient.invalidateQueries({ queryKey: keys.portfolio('me') })
    } catch (error) {
      setStep({ kind: 'error', line: friendlyError(error, 'Hyperliquid didn’t take it. Try again.') })
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {action === 'deposit' && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3.5 py-2.5 ring-1 ring-hairline ring-inset">
          <span className="text-xs text-muted-ink">Validator</span>
          {validators.data?.length ? (
            <ChoiceMenu
              label="Validator"
              value={validator?.address ?? ''}
              options={validators.data.slice(0, 12).map((v) => ({
                value: v.address,
                label: `${v.name} · ${apy(v.apr)} · fee ${Math.round(v.commission * 100)}%`,
              }))}
              onChange={setChosen}
            />
          ) : (
            <span className="text-sm text-muted-ink">
              {validators.isPending ? 'Reading…' : 'None answering'}
            </span>
          )}
        </div>
      )}
      <AmountField
        id="hype-amount"
        label={action === 'deposit' ? 'Stake' : 'Unstake'}
        value={amount}
        onChange={(v) => decimal(v) && setAmount(v)}
        unit="HYPE"
        hint={
          <button
            type="button"
            onClick={() => setAmount(String(floorTo(max, 4)))}
            className="font-medium text-accent-ink hover:underline"
          >
            {action === 'deposit' ? 'Max' : 'All'} {floorTo(max, 4)}
          </button>
        }
      />
      {wrongWallet ? (
        <p className="rounded-md bg-warn-soft px-3 py-2.5 text-sm text-body">
          Switch your wallet to {shortAddress(account)}: only the account’s owner can stake its HYPE.
        </p>
      ) : (
        <Button
          size="lg"
          className="w-full"
          disabled={busy || (isConnected && (value <= 0 || value > max * 1.000001))}
          onClick={() => void run()}
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {!isConnected
            ? 'Connect your wallet'
            : action === 'deposit'
              ? `Stake ${amount || ''} HYPE`
              : `Unstake ${amount || ''} HYPE`}
        </Button>
      )}
      {step.kind !== 'idle' && (
        <p
          role="status"
          className={cn(
            'flex items-start gap-1.5 text-sm',
            step.kind === 'error' ? 'text-down' : step.kind === 'done' ? 'text-up' : 'text-muted-ink',
          )}
        >
          {step.kind === 'done' && <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {step.kind === 'error' && <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {step.line}
        </p>
      )}
      <p className="text-xs text-faint">
        Your wallet signs each step on Hyperliquid{testnet ? ' Testnet' : ''}. Sōba never holds your HYPE.
      </p>
    </div>
  )
}

/** The staking flow with the wallet kit (loaded only when this sheet opens). */
export function HypeStake(props: { product: EarnProduct; action: EarnAction; account: string }) {
  if (!walletsEnabled) return <p className="text-sm text-muted-ink">Wallets aren’t set up on this server.</p>
  return (
    <WalletProvider>
      <HypeStakeInner {...props} />
    </WalletProvider>
  )
}
