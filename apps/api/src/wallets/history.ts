import { type Mode, NANSEN, type VenueId, WALLET_HISTORY, type WalletMove, type WalletTx } from '@soba/core'
import { Address } from '@ton/core'
import { z } from 'zod'
import { nansenAvailable, nansenRead } from '../nansen/client'
import { USER_AGENT } from '../net/user-agent'
import { chainByKey, explorerTxUrl } from './evm/chains'
import { toncenter } from './ton/chain'

/**
 * A wallet's on-chain history for Activity (plan R4-5), from sources that
 * allow server reads: Nansen for EVM mainnets (Ethereum, Base, Arbitrum,
 * Polygon, BNB: one cached read per wallet, counted against Nansen's daily
 * budget), Blockscout for Sepolia and Base Sepolia (keyless), toncenter for
 * TON (Sōba's key). Other testnets have no free source: there Activity shows
 * Sōba's own sends only.
 */

export interface WalletRef {
  id: string
  venue: VenueId
  mode: Mode
  address: string
}

const TIMEOUT_MS = 12_000
/** TON and Blockscout are free: read again this often at most. */
const FREE_TTL_MS = 2 * 60_000

const short = (address: string) =>
  address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address

function kindOf(moves: WalletMove[]): WalletTx['kind'] {
  const out = moves.some((m) => m.dir === 'out')
  const into = moves.some((m) => m.dir === 'in')
  return out && into ? 'swap' : out ? 'out' : into ? 'in' : 'call'
}

const largest = (moves: WalletMove[]) => {
  const values = moves.map((m) => m.valueUsd).filter((v): v is number => v !== null)
  return values.length ? Math.max(...values) : null
}

// ── EVM mainnets: Nansen ───────────────────────────────────────────────────

const NansenToken = z.object({
  token_symbol: z.string().nullable().optional(),
  token_amount: z.number().nullable().optional(),
  value_usd: z.number().nullable().optional(),
  from_address: z.string().nullable().optional(),
  to_address: z.string().nullable().optional(),
  from_address_label: z.string().nullable().optional(),
  to_address_label: z.string().nullable().optional(),
})
const NansenTx = z.object({
  chain: z.string(),
  method: z.string().nullable().optional(),
  tokens_sent: z.array(NansenToken).nullable().optional(),
  tokens_received: z.array(NansenToken).nullable().optional(),
  volume_usd: z.number().nullable().optional(),
  block_timestamp: z.string(),
  transaction_hash: z.string(),
})

async function evmMainnet(w: WalletRef): Promise<WalletTx[]> {
  if (!nansenAvailable()) return []
  const from = new Date(Date.now() - WALLET_HISTORY.days * 86_400_000).toISOString().slice(0, 10)
  const read = await nansenRead<{ data?: unknown[] }>(
    `history:${w.address.toLowerCase()}`,
    NANSEN.historyTtlMs,
    '/profiler/address/transactions',
    {
      address: w.address,
      chain: 'all',
      date: { from, to: new Date().toISOString().slice(0, 10) },
      hide_spam_token: true,
      pagination: { page: 1, per_page: WALLET_HISTORY.perWallet },
      order_by: [{ field: 'block_timestamp', direction: 'DESC' }],
    },
  )
  if (!read.ok) return []
  return (read.value.data ?? []).flatMap((raw): WalletTx[] => {
    const tx = NansenTx.safeParse(raw)
    if (!tx.success) return []
    const t = tx.data
    const chain = chainByKey(t.chain)
    if (!chain) return []
    const sent = t.tokens_sent ?? []
    const received = t.tokens_received ?? []
    const move = (token: z.infer<typeof NansenToken>, dir: 'in' | 'out'): WalletMove => ({
      asset: token.token_symbol || '?',
      amount: token.token_amount ?? null,
      dir,
      valueUsd: token.value_usd ?? null,
    })
    const moves = [...sent.map((s) => move(s, 'out')), ...received.map((r) => move(r, 'in'))]
    const other = sent[0]
      ? sent[0].to_address_label || (sent[0].to_address ? short(sent[0].to_address) : null)
      : received[0]
        ? received[0].from_address_label ||
          (received[0].from_address ? short(received[0].from_address) : null)
        : null
    const at = Date.parse(t.block_timestamp.endsWith('Z') ? t.block_timestamp : `${t.block_timestamp}Z`)
    return [
      {
        id: `${w.id}:${t.transaction_hash}`,
        connectionId: w.id,
        venue: w.venue,
        mode: w.mode,
        network: chain.name,
        hash: t.transaction_hash,
        at: Number.isFinite(at) ? at : Date.now(),
        kind: kindOf(moves),
        moves,
        counterparty: other,
        valueUsd: t.volume_usd ?? largest(moves),
        ok: true,
        explorerUrl: explorerTxUrl(chain, t.transaction_hash),
      },
    ]
  })
}

// ── EVM testnets: Blockscout (keyless) ─────────────────────────────────────

/** Testnets whose Blockscout answers server reads. */
const BLOCKSCOUT: Record<string, string> = {
  sepolia: 'https://eth-sepolia.blockscout.com',
  'base-sepolia': 'https://base-sepolia.blockscout.com',
}

const BlockscoutTx = z.object({
  hash: z.string(),
  timestamp: z.string(),
  value: z.string().default('0'),
  status: z.string().nullable().optional(),
  method: z.string().nullable().optional(),
  from: z.object({ hash: z.string() }),
  to: z.object({ hash: z.string(), name: z.string().nullable().optional() }).nullable(),
})
const BlockscoutTransfer = z.object({
  transaction_hash: z.string(),
  timestamp: z.string(),
  from: z.object({ hash: z.string() }),
  to: z.object({ hash: z.string() }),
  total: z.object({ decimals: z.string().nullable(), value: z.string() }),
  token: z.object({ symbol: z.string().nullable() }),
})

async function blockscout(path: string): Promise<{ items?: unknown[] }> {
  const response = await fetch(path, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`Blockscout answered ${response.status}`)
  return (await response.json()) as { items?: unknown[] }
}

async function evmTestnet(w: WalletRef, key: string): Promise<WalletTx[]> {
  const host = BLOCKSCOUT[key]
  const chain = chainByKey(key)
  if (!host || !chain) return []
  const me = w.address.toLowerCase()
  const [txs, transfers] = await Promise.all([
    blockscout(`${host}/api/v2/addresses/${w.address}/transactions`),
    blockscout(`${host}/api/v2/addresses/${w.address}/token-transfers?type=ERC-20`),
  ])
  const byHash = new Map<string, WalletTx>()
  for (const raw of txs.items ?? []) {
    const tx = BlockscoutTx.safeParse(raw)
    if (!tx.success) continue
    const t = tx.data
    const eth = Number(t.value) / 1e18
    const out = t.from.hash.toLowerCase() === me
    const moves: WalletMove[] =
      eth > 0 ? [{ asset: chain.native, amount: eth, dir: out ? 'out' : 'in', valueUsd: null }] : []
    byHash.set(t.hash, {
      id: `${w.id}:${t.hash}`,
      connectionId: w.id,
      venue: w.venue,
      mode: w.mode,
      network: chain.name,
      hash: t.hash,
      at: Date.parse(t.timestamp),
      kind: kindOf(moves),
      moves,
      counterparty: out ? (t.to?.name ?? (t.to ? short(t.to.hash) : null)) : short(t.from.hash),
      valueUsd: null,
      ok: t.status === 'ok',
      explorerUrl: explorerTxUrl(chain, t.hash),
    })
  }
  for (const raw of transfers.items ?? []) {
    const tr = BlockscoutTransfer.safeParse(raw)
    if (!tr.success) continue
    const t = tr.data
    const out = t.from.hash.toLowerCase() === me
    const decimals = Number(t.total.decimals ?? 18)
    const move: WalletMove = {
      asset: t.token.symbol ?? '?',
      amount: Number(t.total.value) / 10 ** decimals,
      dir: out ? 'out' : 'in',
      valueUsd: null,
    }
    const tx = byHash.get(t.transaction_hash)
    const moves = [...(tx?.moves ?? []), move]
    byHash.set(t.transaction_hash, {
      id: `${w.id}:${t.transaction_hash}`,
      connectionId: w.id,
      venue: w.venue,
      mode: w.mode,
      network: chain.name,
      hash: t.transaction_hash,
      at: Date.parse(t.timestamp),
      ok: true,
      explorerUrl: explorerTxUrl(chain, t.transaction_hash),
      ...tx,
      counterparty: tx?.counterparty ?? short(out ? t.to.hash : t.from.hash),
      moves,
      kind: kindOf(moves),
      valueUsd: null,
    })
  }
  return [...byHash.values()]
}

// ── TON: toncenter actions ─────────────────────────────────────────────────

/** USD₮'s jetton master (raw form), the one jetton Sōba's TON wallets hold. */
const USDT_RAW = Address.parse('EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs').toRawString().toUpperCase()

const TonAction = z.object({
  type: z.string(),
  success: z.boolean().nullable().optional(),
  start_utime: z.number(),
  transactions: z.array(z.string()).default([]),
  details: z.record(z.string(), z.unknown()).default({}),
})

async function ton(w: WalletRef): Promise<WalletTx[]> {
  const me = Address.parse(w.address).toRawString().toUpperCase()
  const body = await toncenter<{
    actions?: unknown[]
    address_book?: Record<string, { user_friendly?: string }>
  }>(w.mode, `/actions?account=${encodeURIComponent(w.address)}&limit=${WALLET_HISTORY.perWallet}&sort=desc`)
  const friendly = (raw: unknown) => {
    if (typeof raw !== 'string') return null
    return short(body.address_book?.[raw]?.user_friendly ?? raw)
  }
  const explorer =
    w.mode === 'test' ? 'https://testnet.tonviewer.com/transaction' : 'https://tonviewer.com/transaction'
  return (body.actions ?? []).flatMap((raw): WalletTx[] => {
    const a = TonAction.safeParse(raw)
    if (!a.success) return []
    const { details } = a.data
    const hash = a.data.transactions[0]
    if (!hash) return []
    let moves: WalletMove[] = []
    let other: string | null = null
    if (a.data.type === 'ton_transfer') {
      const out = String(details.source ?? '').toUpperCase() === me
      moves = [
        { asset: 'TON', amount: Number(details.value ?? 0) / 1e9, dir: out ? 'out' : 'in', valueUsd: null },
      ]
      other = friendly(out ? details.destination : details.source)
    } else if (a.data.type === 'jetton_transfer') {
      const out = String(details.sender ?? '').toUpperCase() === me
      const usdt = String(details.asset ?? '').toUpperCase() === USDT_RAW
      const amount = usdt ? Number(details.amount ?? 0) / 1e6 : null
      moves = [
        { asset: usdt ? 'USDT' : 'Token', amount, dir: out ? 'out' : 'in', valueUsd: usdt ? amount : null },
      ]
      other = friendly(out ? details.receiver : details.sender)
    }
    return [
      {
        id: `${w.id}:${hash}`,
        connectionId: w.id,
        venue: w.venue,
        mode: w.mode,
        network: w.mode === 'test' ? 'TON testnet' : 'TON',
        hash,
        at: a.data.start_utime * 1000,
        kind: kindOf(moves),
        moves,
        counterparty: other,
        valueUsd: largest(moves),
        ok: a.data.success !== false,
        explorerUrl: `${explorer}/${encodeURIComponent(hash)}`,
      },
    ]
  })
}

// ── One wallet, cached ─────────────────────────────────────────────────────

const free = new Map<string, { at: number; txs: Promise<WalletTx[]> }>()

function cachedFree(key: string, read: () => Promise<WalletTx[]>): Promise<WalletTx[]> {
  const hit = free.get(key)
  if (hit && Date.now() - hit.at < FREE_TTL_MS) return hit.txs
  const txs = read()
  txs.catch(() => free.delete(key))
  free.set(key, { at: Date.now(), txs })
  return txs
}

/**
 * A wallet's recent transactions, newest first. `testnets`: the EVM testnet
 * keys this wallet uses (only Sepolia and Base Sepolia have a free source).
 * A source that fails gives nothing; the rest still show.
 */
export async function walletHistory(w: WalletRef, testnets: string[] = []): Promise<WalletTx[]> {
  const reads: Promise<WalletTx[]>[] =
    w.venue === 'gram'
      ? [cachedFree(`ton:${w.mode}:${w.address}`, () => ton(w))]
      : w.mode === 'live'
        ? [evmMainnet(w)]
        : testnets
            .filter((key) => BLOCKSCOUT[key])
            .map((key) => cachedFree(`bs:${key}:${w.address.toLowerCase()}`, () => evmTestnet(w, key)))
  const settled = await Promise.allSettled(reads)
  return settled
    .flatMap((s) => (s.status === 'fulfilled' ? s.value : []))
    .flatMap(withoutSpam)
    .sort((a, b) => b.at - a.at)
    .slice(0, WALLET_HISTORY.perWallet)
}

/** A plain ticker: letters, digits and a few marks. Look-alike letters from other alphabets are spam. */
const TICKER = /^[A-Za-z0-9.$₮-]{1,12}$/
/** Less than this arriving is dust (address poisoning), not money. */
const DUST = { usd: 0.01, units: 1e-6 }

/**
 * Leaves out what arrives unasked: nameless or look-alike tokens and dust
 * sent to poison the address book. What the wallet sends always stays.
 */
export function withoutSpam(tx: WalletTx): WalletTx[] {
  const moves = tx.moves.filter(
    (m) =>
      m.dir === 'out' ||
      (TICKER.test(m.asset) &&
        m.asset !== 'Token' &&
        !(m.valueUsd !== null && m.valueUsd < DUST.usd) &&
        !(m.valueUsd === null && m.amount !== null && m.amount < DUST.units)),
  )
  if (tx.moves.length && !moves.length) return []
  return [{ ...tx, moves, kind: kindOf(moves) }]
}
