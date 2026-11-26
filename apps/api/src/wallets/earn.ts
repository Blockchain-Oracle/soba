import type { EarnProduct, Holding, Mode } from '@soba/core'
import { Address, beginCell, toNano } from '@ton/core'
import { encodeFunctionData, erc20Abi, maxUint256, parseAbi } from 'viem'
import { formatQty } from '../cards/numbers'
import type { ConnectionRow } from '../connections/repo'
import { USER_AGENT } from '../net/user-agent'
import type { EarnOrder } from '../venues/types'
import { publicClientFor } from './evm/balances'
import { caip, chainByKey, explorerTxUrl, type WalletChain } from './evm/chains'
import { type EvmTx, wcSendTx } from './evm/walletconnect'
import { usdPrice } from './prices'
import { explain, type SendOutcome } from './send'
import { waitForTonTx } from './ton/chain'
import { tonSendMessages } from './ton/connect'

/**
 * Earning from a wallet (plan R4-6): Tonstakers (tsTON) from a TON wallet over
 * TON Connect; Aave (USDC on Base, test USDC on Base Sepolia) and Lido (ETH on
 * Ethereum) from an EVM wallet over WalletConnect. Each move is a transaction
 * the person approves in their wallet; Sōba builds it, shows the read-back,
 * and waits for it to land.
 */

const TIMEOUT_MS = 10_000
const READ_TTL_MS = 60_000
const RECEIPT_MS = 120_000

// ── Tonstakers (TON) ───────────────────────────────────────────────────────
// Addresses, op codes and fees from the official tonstakers-sdk (src/constants.ts, src/tonstakers.ts).

const TONSTAKERS_POOL: Record<Mode, string> = {
  live: 'EQCkWxfyhAkim3g2DjKQQg8T5P4g-Q1-K_jErGcDJZ4i-vqR',
  test: 'kQANFsYyYn-GSZ4oajUJmboDURZU-udMHf9JxzO4vYM_hFP3',
}
const TONAPI: Record<Mode, string> = { live: 'https://tonapi.io', test: 'https://testnet.tonapi.io' }
const OP_STAKE = 0x47d54391
const OP_BURN = 0x595f07bc
/** The SDK's default partner code (stakes are credited to it unless an app has its own). */
const PARTNER_CODE = 0x000000106796caefn
/** The pool keeps 1 TON per stake and 1.05 TON per unstake for its fees (excess comes back). */
const STAKE_FEE = toNano('1')
const UNSTAKE_FEE = toNano('1.05')
/** What a TON wallet keeps for those fees and its own gas (the SDK's recommended reserve). */
const TON_RESERVE = 1.1
const MIN_STAKE_TON = 1

const tonapiCache = new Map<string, { at: number; value: Promise<unknown> }>()

function tonapi<T>(mode: Mode, path: string): Promise<T | null> {
  const key = `${mode}:${path}`
  const hit = tonapiCache.get(key)
  if (hit && Date.now() - hit.at < READ_TTL_MS) return hit.value as Promise<T | null>
  const value = fetch(`${TONAPI[mode]}${path}`, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).then(async (r) => {
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`tonapi answered ${r.status}`)
    return (await r.json()) as T
  })
  value.catch(() => tonapiCache.delete(key))
  tonapiCache.set(key, { at: Date.now(), value })
  return value
}

interface PoolInfo {
  pool: { apy: number; min_stake: number; liquid_jetton_master?: string }
}
interface PoolData {
  decoded?: { total_balance?: number | string; supply?: number | string }
}
interface JettonBalance {
  balance: string
  wallet_address: { address: string }
}

/** The pool's APY, its tsTON master, and how many TON one tsTON is worth now. */
async function tonstakersPool(mode: Mode) {
  const pool = TONSTAKERS_POOL[mode]
  const [info, data] = await Promise.all([
    tonapi<PoolInfo>(mode, `/v2/staking/pool/${pool}`),
    tonapi<PoolData>(mode, `/v2/blockchain/accounts/${pool}/methods/get_pool_full_data`),
  ])
  const total = Number(data?.decoded?.total_balance ?? 0)
  const supply = Number(data?.decoded?.supply ?? 0)
  return {
    apy: info ? info.pool.apy / 100 : null,
    master: info?.pool.liquid_jetton_master ?? null,
    rate: total > 0 && supply > 0 ? total / supply : null,
  }
}

async function tonstakersProduct(conn: ConnectionRow, holdings: Holding[]): Promise<EarnProduct> {
  const { mode } = conn
  const pool = await tonstakersPool(mode)
  const held = pool.master
    ? await tonapi<JettonBalance>(
        mode,
        `/v2/accounts/${encodeURIComponent(conn.accountRef)}/jettons/${pool.master}`,
      )
    : null
  const tsTon = held ? Number(held.balance) / 1e9 : 0
  const ton = holdings.find((h) => h.asset === 'TON')
  const tonPrice = ton && ton.amount > 0 ? ton.valueUsd / ton.amount : await usdPrice('TON')
  const inTon = tsTon * (pool.rate ?? 1)
  const available = Math.max(0, (ton?.amount ?? 0) - TON_RESERVE)
  return {
    id: `${conn.id}:tsTON`,
    key: 'tsTON',
    connectionId: conn.id,
    venue: conn.venue,
    mode,
    kind: 'stake',
    name: 'Tonstakers',
    asset: 'TON',
    network: mode === 'test' ? 'TON testnet' : 'TON',
    apy: pool.apy,
    terms: 'You hold tsTON while it earns. Unstaking pays out after the pool’s round ends',
    available,
    position: tsTon > 0 ? { amount: inTon, valueUsd: inTon * (tonPrice ?? 0) } : null,
    signer: 'wallet',
    can: [
      ...(available >= MIN_STAKE_TON ? (['deposit'] as const) : []),
      ...(tsTon > 0 ? (['withdraw'] as const) : []),
    ],
  }
}

async function runTonstakers(conn: ConnectionRow, order: EarnOrder): Promise<SendOutcome> {
  const { mode } = conn
  if (order.action === 'deposit') {
    if (order.amount < MIN_STAKE_TON) return { ok: false, headline: `Stake at least ${MIN_STAKE_TON} TON` }
    const body = beginCell().storeUint(OP_STAKE, 32).storeUint(1, 64).storeUint(PARTNER_CODE, 64).endCell()
    const boc = await tonSendMessages({
      connectionId: conn.id,
      mode,
      messages: [
        {
          address: TONSTAKERS_POOL[mode],
          amount: (toNano(order.amount.toFixed(9)) + STAKE_FEE).toString(),
          payload: body.toBoc().toString('base64'),
        },
      ],
    })
    const landed = await waitForTonTx(boc, mode)
    const headline = `Staked ${formatQty(order.amount)} TON with Tonstakers`
    return landed
      ? { ok: true, headline, detail: 'You get tsTON; it earns from now', url: landed.url, ref: landed.hash }
      : { ok: true, headline, detail: 'Approved; landing on TON shortly' }
  }
  const pool = await tonstakersPool(mode)
  if (!pool.master || !pool.rate)
    return { ok: false, headline: 'Tonstakers isn’t answering', detail: 'Try again in a minute' }
  const held = await tonapi<JettonBalance>(
    mode,
    `/v2/accounts/${encodeURIComponent(conn.accountRef)}/jettons/${pool.master}`,
  )
  const balance = held ? BigInt(held.balance) : 0n
  if (!held || balance === 0n) return { ok: false, headline: 'No tsTON to unstake' }
  const wanted = order.all ? balance : BigInt(Math.floor((order.amount / pool.rate) * 1e9))
  const burn = wanted > balance ? balance : wanted
  const owner = Address.parse(conn.accountRef)
  const body = beginCell()
    .storeUint(OP_BURN, 32)
    .storeUint(0, 64)
    .storeCoins(burn)
    .storeAddress(owner)
    // Standard unstake: not "wait for round end", not "instant or fail".
    .storeMaybeRef(beginCell().storeUint(0, 1).storeUint(0, 1).endCell())
    .endCell()
  const boc = await tonSendMessages({
    connectionId: conn.id,
    mode,
    messages: [
      {
        address: Address.parse(held.wallet_address.address).toString({
          bounceable: true,
          testOnly: mode === 'test',
        }),
        amount: UNSTAKE_FEE.toString(),
        payload: body.toBoc().toString('base64'),
      },
    ],
  })
  const landed = await waitForTonTx(boc, mode)
  const headline = `Unstaking ${formatQty(Number(burn) / 1e9)} tsTON`
  return landed
    ? {
        ok: true,
        headline,
        detail: 'TON comes back after the pool’s round ends',
        url: landed.url,
        ref: landed.hash,
      }
    : { ok: true, headline, detail: 'Approved; landing on TON shortly' }
}

// ── Aave and Lido (EVM) ────────────────────────────────────────────────────
// Addresses from bgd-labs/aave-address-book (AaveV3Base, AaveV3BaseSepolia, MiscBaseSepolia) and docs.lido.fi.

interface AaveMarket {
  pool: `0x${string}`
  usdc: `0x${string}`
  aToken: `0x${string}`
  /** Base Sepolia: Aave's own test USDC comes from its public faucet. */
  faucet?: `0x${string}`
}
const AAVE: Record<string, AaveMarket> = {
  base: {
    pool: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5',
    usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    aToken: '0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB',
  },
  'base-sepolia': {
    pool: '0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27',
    usdc: '0xba50Cd2A20f6DA35D788639E581bca8d0B5d4D5f',
    aToken: '0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC',
    faucet: '0xD9145b5F45Ad4519c7ACcD6E0A4A82e83bB8A6Dc',
  },
}
/** Test USDC the faucet gives per tap. */
const FAUCET_USDC = 100
const LIDO = '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84' as const
const LIDO_APR = 'https://eth-api.lido.fi/v1/protocol/steth/apr/sma'
/** ETH a wallet keeps for gas when staking the rest. */
const ETH_GAS_RESERVE = 0.005

const POOL_ABI = parseAbi([
  'struct ReserveConfigurationMap { uint256 data; }',
  'struct ReserveData { ReserveConfigurationMap configuration; uint128 liquidityIndex; uint128 currentLiquidityRate; uint128 variableBorrowIndex; uint128 currentVariableBorrowRate; uint128 currentStableBorrowRate; uint40 lastUpdateTimestamp; uint16 id; address aTokenAddress; address stableDebtTokenAddress; address variableDebtTokenAddress; address interestRateStrategyAddress; uint128 accruedToTreasury; uint128 unbacked; uint128 isolationModeTotalDebt; }',
  'function getReserveData(address asset) view returns (ReserveData)',
  'function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)',
  'function withdraw(address asset, uint256 amount, address to) returns (uint256)',
])
const FAUCET_ABI = parseAbi(['function mint(address token, address to, uint256 amount) returns (uint256)'])
const LIDO_ABI = parseAbi(['function submit(address referral) payable returns (uint256)'])
const SECONDS_PER_YEAR = 31_536_000

/** Aave's supply rate (ray, per year, simple) as a compounded yearly rate (aave-utilities). */
export function aaveApy(liquidityRateRay: bigint): number {
  const apr = Number(liquidityRateRay) / 1e27
  return (1 + apr / SECONDS_PER_YEAR) ** SECONDS_PER_YEAR - 1
}

/** The EVM networks this wallet approved, by key. */
function approved(conn: ConnectionRow): Set<string> {
  const chains = Array.isArray(conn.meta.chains) ? (conn.meta.chains as string[]) : []
  return new Set(
    Object.keys({ ...AAVE, ethereum: 1 })
      .map((key) => chainByKey(key))
      .filter((c): c is WalletChain => Boolean(c && chains.includes(caip(c))))
      .map((c) => c.key),
  )
}

async function aaveProduct(conn: ConnectionRow, key: string): Promise<EarnProduct | null> {
  const market = AAVE[key]
  const chain = chainByKey(key)
  if (!market || !chain) return null
  const client = publicClientFor(chain)
  const owner = conn.accountRef as `0x${string}`
  const [reserve, supplied, wallet] = await Promise.all([
    client.readContract({
      address: market.pool,
      abi: POOL_ABI,
      functionName: 'getReserveData',
      args: [market.usdc],
    }),
    client.readContract({ address: market.aToken, abi: erc20Abi, functionName: 'balanceOf', args: [owner] }),
    client.readContract({ address: market.usdc, abi: erc20Abi, functionName: 'balanceOf', args: [owner] }),
  ])
  const amount = Number(supplied) / 1e6
  const available = Number(wallet) / 1e6
  return {
    id: `${conn.id}:aave-usdc-${key}`,
    key: `aave-usdc-${key}`,
    connectionId: conn.id,
    venue: conn.venue,
    mode: conn.mode,
    kind: 'lend',
    name: 'Aave',
    asset: 'USDC',
    network: chain.name,
    apy: aaveApy(reserve.currentLiquidityRate),
    terms: market.faucet
      ? 'Aave’s test USDC (free from its faucet). Take it out any time'
      : 'Lent on Aave; take it out any time while the market has cash',
    available,
    position: amount > 0.005 ? { amount, valueUsd: amount } : null,
    signer: 'wallet',
    can: [
      ...(available >= 1 ? (['deposit'] as const) : []),
      ...(amount > 0.005 ? (['withdraw'] as const) : []),
      ...(market.faucet ? (['faucet'] as const) : []),
    ],
  }
}

let lidoApr: { at: number; value: Promise<number | null> } | null = null
function lidoApy(): Promise<number | null> {
  if (lidoApr && Date.now() - lidoApr.at < 10 * READ_TTL_MS) return lidoApr.value
  const value = fetch(LIDO_APR, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
    .then((r) => (r.ok ? (r.json() as Promise<{ data?: { smaApr?: number } }>) : null))
    .then((b) => (typeof b?.data?.smaApr === 'number' ? b.data.smaApr / 100 : null))
  value.catch(() => {
    lidoApr = null
  })
  lidoApr = { at: Date.now(), value }
  return value
}

async function lidoProduct(conn: ConnectionRow, holdings: Holding[]): Promise<EarnProduct | null> {
  const chain = chainByKey('ethereum')
  if (!chain) return null
  const owner = conn.accountRef as `0x${string}`
  const [stEth, apy, eth] = await Promise.all([
    publicClientFor(chain).readContract({
      address: LIDO,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [owner],
    }),
    lidoApy().catch(() => null),
    usdPrice('ETH'),
  ])
  const amount = Number(stEth) / 1e18
  const ethHeld = holdings.find((h) => h.asset === 'ETH' && h.network === 'Ethereum')?.amount ?? 0
  const available = Math.max(0, ethHeld - ETH_GAS_RESERVE)
  return {
    id: `${conn.id}:lido`,
    key: 'lido',
    connectionId: conn.id,
    venue: conn.venue,
    mode: conn.mode,
    kind: 'stake',
    name: 'Lido',
    asset: 'ETH',
    network: 'Ethereum',
    apy,
    terms: 'You hold stETH while it earns. Unstaking goes through Lido’s queue (days), on Lido',
    available,
    position: amount > 1e-6 ? { amount, valueUsd: amount * (eth ?? 0) } : null,
    signer: 'wallet',
    can: available > 0.001 ? ['deposit'] : [],
  }
}

async function evmSend(conn: ConnectionRow, chain: WalletChain, tx: EvmTx) {
  const hash = await wcSendTx({ topic: String(conn.meta.topic ?? ''), chain, tx })
  const receipt = await publicClientFor(chain)
    .waitForTransactionReceipt({ hash, timeout: RECEIPT_MS })
    .catch(() => null)
  return { hash, status: receipt ? receipt.status : ('pending' as const) }
}

async function runAave(conn: ConnectionRow, key: string, order: EarnOrder): Promise<SendOutcome> {
  const market = AAVE[key]
  const chain = chainByKey(key)
  if (!market || !chain) return { ok: false, headline: 'Aave isn’t on this network' }
  const owner = conn.accountRef as `0x${string}`
  const tx = (to: `0x${string}`, data: `0x${string}`): EvmTx => ({ from: owner, to, data, value: 0n })
  const where = { url: undefined as string | undefined, ref: undefined as string | undefined }
  const done = (hash: `0x${string}`) => {
    where.url = explorerTxUrl(chain, hash) ?? undefined
    where.ref = hash
  }

  if (order.action === 'faucet') {
    if (!market.faucet) return { ok: false, headline: 'No faucet on this network' }
    const minted = await evmSend(
      conn,
      chain,
      tx(
        market.faucet,
        encodeFunctionData({
          abi: FAUCET_ABI,
          functionName: 'mint',
          args: [market.usdc, owner, BigInt(FAUCET_USDC * 1e6)],
        }),
      ),
    )
    done(minted.hash)
    return minted.status === 'reverted'
      ? { ok: false, headline: 'The faucet didn’t pay out', ...where }
      : {
          ok: true,
          headline: `Got ${FAUCET_USDC} test USDC from Aave’s faucet`,
          detail: `On ${chain.name}`,
          ...where,
        }
  }

  const units = BigInt(Math.floor(order.amount * 1e6))
  if (order.action === 'deposit') {
    const allowance = await publicClientFor(chain).readContract({
      address: market.usdc,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [owner, market.pool],
    })
    if (allowance < units) {
      // Exactly this amount, never an open-ended approval.
      const approval = await evmSend(
        conn,
        chain,
        tx(
          market.usdc,
          encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [market.pool, units] }),
        ),
      )
      if (approval.status !== 'success') {
        done(approval.hash)
        return {
          ok: false,
          headline: approval.status === 'reverted' ? 'The approval failed' : 'The approval is still landing',
          detail: 'Nothing was supplied. Try again in a minute',
          ...where,
        }
      }
    }
    const supplied = await evmSend(
      conn,
      chain,
      tx(
        market.pool,
        encodeFunctionData({ abi: POOL_ABI, functionName: 'supply', args: [market.usdc, units, owner, 0] }),
      ),
    )
    done(supplied.hash)
    return supplied.status === 'reverted'
      ? { ok: false, headline: 'Aave didn’t take the deposit', detail: 'Nothing was supplied', ...where }
      : {
          ok: true,
          headline: `Supplied ${formatQty(order.amount)} USDC to Aave`,
          detail:
            supplied.status === 'success' ? `Confirmed on ${chain.name}` : `Landing on ${chain.name} shortly`,
          ...where,
        }
  }

  const withdrawn = await evmSend(
    conn,
    chain,
    tx(
      market.pool,
      encodeFunctionData({
        abi: POOL_ABI,
        functionName: 'withdraw',
        args: [market.usdc, order.all ? maxUint256 : units, owner],
      }),
    ),
  )
  done(withdrawn.hash)
  return withdrawn.status === 'reverted'
    ? {
        ok: false,
        headline: 'Aave didn’t pay out',
        detail: 'The market may be short of cash; try less',
        ...where,
      }
    : {
        ok: true,
        headline: order.all
          ? 'Took all your USDC out of Aave'
          : `Took ${formatQty(order.amount)} USDC out of Aave`,
        detail:
          withdrawn.status === 'success' ? `Confirmed on ${chain.name}` : `Landing on ${chain.name} shortly`,
        ...where,
      }
}

async function runLido(conn: ConnectionRow, order: EarnOrder): Promise<SendOutcome> {
  const chain = chainByKey('ethereum')
  if (!chain || order.action !== 'deposit') return { ok: false, headline: 'Unstake on Lido’s own site' }
  const owner = conn.accountRef as `0x${string}`
  const staked = await evmSend(conn, chain, {
    from: owner,
    to: LIDO,
    data: encodeFunctionData({
      abi: LIDO_ABI,
      functionName: 'submit',
      args: ['0x0000000000000000000000000000000000000000'],
    }),
    value: BigInt(Math.floor(order.amount * 1e18)),
  })
  const url = explorerTxUrl(chain, staked.hash) ?? undefined
  return staked.status === 'reverted'
    ? { ok: false, headline: 'Lido didn’t take the stake', url, ref: staked.hash }
    : {
        ok: true,
        headline: `Staked ${formatQty(order.amount)} ETH with Lido`,
        detail:
          staked.status === 'success' ? 'You get stETH; it earns from now' : 'Landing on Ethereum shortly',
        url,
        ref: staked.hash,
      }
}

// ── One wallet ─────────────────────────────────────────────────────────────

/** A wallet's Earn products, with what it holds in each. A product whose read fails is left out. */
export async function walletEarn(conn: ConnectionRow, holdings: Holding[]): Promise<EarnProduct[]> {
  if (conn.venue === 'gram') return [await tonstakersProduct(conn, holdings)]
  if (conn.venue !== 'trust') return []
  const nets = approved(conn)
  const reads: Promise<EarnProduct | null>[] = []
  if (conn.mode === 'live') {
    if (nets.has('base')) reads.push(aaveProduct(conn, 'base'))
    if (nets.has('ethereum')) reads.push(lidoProduct(conn, holdings))
  } else if (nets.has('base-sepolia')) reads.push(aaveProduct(conn, 'base-sepolia'))
  const settled = await Promise.allSettled(reads)
  return settled.flatMap((s) => (s.status === 'fulfilled' && s.value ? [s.value] : []))
}

/** Run one Earn move in the wallet and wait for it (the person approves each transaction). */
export async function runWalletEarn(conn: ConnectionRow, order: EarnOrder): Promise<SendOutcome> {
  try {
    const { key } = order.product
    if (key === 'tsTON') return await runTonstakers(conn, order)
    if (key === 'lido') return await runLido(conn, order)
    if (key.startsWith('aave-usdc-')) return await runAave(conn, key.slice('aave-usdc-'.length), order)
    return { ok: false, headline: 'Sōba can’t move this one' }
  } catch (error) {
    return explain(error, conn.venue === 'gram' ? 'Gram Wallet' : 'Trust Wallet')
  }
}
